// Helper to interact with filesystem
function writeTempHtml(html) {
    try {
        const fs = window.require ? window.require('fs') : require('fs');
        const path = window.require ? window.require('path') : require('path');
        const os = window.require ? window.require('os') : require('os');

        // Use system temp dir to avoid path/permission issues
        const tmpDir = os.tmpdir();
        const filePath = path.join(tmpDir, 'doom_debug.html');

        fs.writeFileSync(filePath, html, 'utf8');
        return 'file://' + filePath;
    } catch (e) {
        console.error('[Doom] FS Write Failed:', e);
        return null;
    }
}

function openDebugWindow(setExternalWindowId, folderPath) {
    let BrowserWindow;
    try {
        const electron = require('@electron/remote') || require('electron').remote || {};
        BrowserWindow = electron.BrowserWindow;
    } catch (e) { }

    if (!BrowserWindow) {
        console.error('[Doom] BrowserWindow not available for external mode.');
        // Fallback for non-electron environments
        const win = window.open('', 'DoomDiagnostics', 'width=450,height=900');
        setupExternalContent(win, null, null, folderPath);
        return;
    }

    let mainWinId = null;
    let mainVcId = null;
    try {
        const remote = window.require ? window.require('@electron/remote') : require('@electron/remote');
        const curr = remote.getCurrentWindow();
        mainWinId = curr.id;
        mainVcId = curr.webContents.id;
    } catch (e) {
        console.error('[Doom] ID lookup failed:', e);
    }

    // Load saved bounds
    let bounds = { width: 400, height: 560 };
    try {
        const saved = localStorage.getItem('doom-debug-bounds');
        if (saved) {
            const parsed = JSON.parse(saved);
            bounds = { ...bounds, ...parsed };
        }
    } catch (e) { }

    const win = new BrowserWindow({
        ...bounds,
        title: 'DOOM MEMORY DIAGNOSTICS [BETA]',
        backgroundColor: '#0d0d1a',
        alwaysOnTop: true,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            webviewTag: true,
            enableRemoteModule: true,
            webSecurity: false
        }
    });

    // Save bounds on change
    function saveBounds() {
        try {
            const b = win.getBounds();
            localStorage.setItem('doom-debug-bounds', JSON.stringify(b));
        } catch (e) { }
    }
    win.on('move', saveBounds);
    win.on('resize', saveBounds);

    try {
        const remote = window.require ? window.require('@electron/remote') : require('@electron/remote');
        remote.require('@electron/remote/main').enable(win.webContents);
    } catch (e) { }

    setupExternalContent(win, mainWinId, mainVcId, folderPath);
    setExternalWindowId(win.id);
}

function setupExternalContent(target, mainWinId, mainVcId, folderPath) {
    const html = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta http-equiv="Content-Security-Policy" content="script-src 'self' 'unsafe-inline' 'unsafe-eval' file: data: *; style-src 'self' 'unsafe-inline' *;">
            <style>
                body { background: #0d0d1a; color: #eee; font-family: 'Consolas', 'Monaco', monospace; margin: 0; padding: 10px; font-size: 11px; overflow-x: hidden; }
                .header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 1px solid #333; margin-bottom: 15px; }
                .brand { color: #a076f9; font-weight: bold; letter-spacing: 2px; }
                .status { color: #4f4; }
                
                /* TABS */
                .tabs { display: flex; gap: 5px; margin-bottom: 15px; }
                .tab { padding: 6px 12px; background: rgba(255,255,255,0.05); cursor: pointer; border-radius: 4px; border: 1px solid transparent; opacity: 0.6; }
                .tab.active { background: #a076f9; color: white; opacity: 1; font-weight: bold; }
                
                .view { display: none; }
                .view.active { display: block; }
                
                /* COMPONENTS */
                button { background: #a076f9; color: white; border: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font-family: inherit; font-weight: bold; }
                button.dim { background: rgba(255,255,255,0.1); }
                input { background: #1a1a2e; border: 1px solid #333; color: white; padding: 6px; border-radius: 4px; font-family: inherit; }
                
                .panel { background: rgba(0,0,0,0.3); padding: 10px; border-radius: 8px; border: 1px solid #333; margin-bottom: 10px; }
                
                /* HEX INSPECTOR */
                .hex-row { display: flex; font-size: 10px; font-family: 'Courier New', monospace; padding: 2px 0; border-bottom: 1px solid #111; }
                .hex-addr { color: #a076f9; width: 60px; margin-right: 10px; opacity: 0.8; }
                .hex-bytes { display: grid; grid-template-columns: repeat(16, 1fr); gap: 2px; width: 220px; }
                .byte { text-align: center; color: #eee; cursor: pointer; border-radius: 2px; }
                .byte:hover { background: #a076f9; color: white; font-weight: bold; }
                .hex-ascii { margin-left: 10px; color: #aaa; letter-spacing: 1px; }

                /* WATCHLIST */
                .watch-item { display: flex; justify-content: space-between; align-items: center; padding: 6px; background: rgba(255,255,255,0.03); margin-bottom: 4px; border-left: 3px solid #a076f9; }
                .watch-val { font-size: 13px; font-weight: bold; color: #4f4; }
                
                .matches-list { max-height: 150px; overflow-y: auto; margin-top: 10px; }
                .match-row { display: flex; justify-content: space-between; padding: 4px; background: rgba(0,0,0,0.2); margin-bottom: 2px; cursor: pointer; }
                .match-row:hover { background: rgba(160,118,249,0.2); }
            </style>
        </head>
        <body>
            <div class="header">
                <span class="brand">DOOM::DEBUG</span>
                <div style="text-align: right">
                    <span id="status" class="status">CONNECTING...</span>
                    <div id="scanner-status" style="font-size: 8px; color: #a076f9; opacity: 0.8; margin-top: 2px;">Scanner: Initializing...</div>
                </div>
            </div>
            <div id="debug-log" style="font-family:monospace; font-size:9px; color:#aaa; max-height:100px; overflow-y:auto; border-bottom:1px solid #333; margin-bottom:10px;"></div>

            <div class="panel" id="editPanel" style="display:none; border: 1px solid #a076f9; background: rgba(160, 118, 249, 0.1); margin-bottom: 15px;">
                <div style="display:flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
                    <div style="opacity:0.7;">MODIFY ADDR: <span id="editAddr" style="color:#a076f9; font-weight:bold;"></span></div>
                    <button class="dim" style="padding: 2px 8px; font-size: 10px;" onclick="el('editPanel').style.display='none'">CANCEL</button>
                </div>
                
                <!-- DATA INSPECTOR -->
                <div style="background:rgba(0,0,0,0.3); padding:5px; margin-bottom:10px; border-radius:4px; font-size:10px; font-family:monospace;">
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:2px;">
                        <div style="color:#aaa;">Uint8: <span id="valU8" style="color:#4f4;">-</span></div>
                        <div style="color:#aaa;">Int8: <span id="valI8" style="color:#4f4;">-</span></div>
                        <div style="color:#aaa;">Int16: <span id="valI16" style="color:#adf;">-</span></div>
                        <div style="color:#aaa;">Int32: <span id="valI32" style="color:#fa4;">-</span></div>
                    </div>
                    <div style="margin-top:4px; padding-top:4px; border-top:1px solid #333; color:#aaa;">
                        ASCII: <span id="valAscii" style="color:#fff; font-weight:bold;">-</span>
                        <div style="font-size:8px; opacity:0.5; margin-top:2px;">(Right column shows ASCII representation)</div>
                    </div>
                </div>

                <div style="display:flex; gap:5px;">
                    <input id="editVal" type="number" style="flex:1" placeholder="Value...">
                    <select id="editType" style="background:#1a1a2e; color:white; border:1px solid #333;">
                        <option value="Int32">Int32</option>
                        <option value="Int16">Int16</option>
                        <option value="Int8">Byte</option>
                    </select>
                    <button onclick="commitEdit()">WRITE</button>
                </div>
                <div style="font-size: 9px; opacity: 0.5; margin-top: 5px;">TIP: Use Int32 for Health/Score. Game updates immediately on WRITE.</div>
            </div>

            <div class="tabs">
                <div class="tab active" onclick="switchTab(0)">HUNTER</div>
                <div class="tab" onclick="switchTab(1)">INSPECTOR</div>
                <div class="tab" onclick="switchTab(2)">WATCH</div>
                <div class="tab" onclick="switchTab(3)">STRUCTS</div>
                <div class="tab" onclick="switchTab(4)">CHEATS</div>
            </div>

            <!-- TAB 0: HUNTER -->
            <div id="view-0" class="view active">
                <div class="panel">
                    <div style="margin-bottom: 10px; opacity: 0.7;">MEMORY SEARCH</div>
                    <div style="display: flex; gap: 5px;">
                        <input id="huntVal" type="number" placeholder="Value..." style="flex:1">
                        <button onclick="doHunt('Int32')">Int32</button>
                        <button class="dim" onclick="doHunt('Int16')">Int16</button>
                        <button class="dim" onclick="doHunt('Int8')">Byte</button>
                    </div>
                </div>
                
                <div class="panel">
                    <div style="display: flex; gap: 5px;">
                        <button onclick="doCmd('DOOM_BASELINE')" style="flex:1" class="dim" title="Capture current memory state">SNAPSHOT</button>
                        <button onclick="doCmd('DOOM_COMPARE', { value: el('huntVal').value })" style="flex:1" title="Compare with Snapshot (0 -> X)">COMPARE</button>
                        <button onclick="doCmd('DOOM_HUNT_FILTER', { value: el('huntVal').value })" style="flex:1; background:#6441a5; color:white; border:1px solid #a076f9;" title="Keep only current results that match this value">FILTER</button>
                    </div>
                </div>

                <div class="panel" id="matchesPanel" style="display:none">
                    <div style="opacity: 0.7; border-bottom: 1px solid #333; margin-bottom: 5px;">MATCHES</div>
                    <div id="matches" class="matches-list"></div>
                </div>
            </div>

            <!-- TAB 1: INSPECTOR -->
            <div id="view-1" class="view">
                <div class="panel">
                    <div style="display: flex; gap: 5px; margin-bottom: 5px;">
                        <input id="inspectAddr" type="text" placeholder="Goto Addr (0x...)" style="flex:1">
                        <button onclick="gotoAddr()">GO</button>
                    </div>
                    <div style="display: flex; gap: 5px; margin-bottom: 10px;">
                        <input id="quickSearchVal" type="number" placeholder="Quick Find Value..." style="flex:1; border:1px solid #6441a5;">
                        <button onclick="doQuickSearch()" style="background:#6441a5;">FIND</button>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <button class="dim" onclick="movePage(-256)">PREV</button>
                        <span id="currPage" style="line-height: 25px; opacity:0.5;">-</span>
                        <button class="dim" onclick="movePage(256)">NEXT</button>
                    </div>
                    <div id="hexView" style="position:relative;"></div>
                    <div style="font-size: 9px; opacity: 0.4; text-align: center; margin-top: 10px;">TIP: Click any byte to Inspect & Edit</div>
                </div>
            </div>

            <!-- TAB 2: WATCHLIST -->
            <div id="view-2" class="view">
                <div class="panel">
                    <div style="display: flex; gap: 5px; margin-bottom: 5px;">
                        <input id="watchAddr" type="text" placeholder="Addr/Offset..." style="flex:1">
                        <select id="watchType" style="background:#1a1a2e; color:white; border:1px solid #333; width:80px;">
                            <option value="Int32">Int32</option>
                            <option value="Int16">Int16</option>
                            <option value="Int8">Int8</option>
                        </select>
                    </div>
                    <div style="display: flex; gap: 5px; margin-bottom: 10px;">
                        <input id="watchLabel" type="text" placeholder="Label (e.g. HEALTH)..." style="flex:1">
                        <button onclick="addWatch()" style="width:40px;">+</button>
                    </div>
                    <div id="watchlist"></div>
                </div>
            </div>

            <!-- TAB 3: STRUCTS -->
            <div id="view-3" class="view">
                <div class="panel">
                    <div style="opacity: 0.7; margin-bottom: 10px; border-bottom: 1px solid #333; padding-bottom: 5px; color:#4f4;">
                        BASE: Hb+0 (Gametic Area)
                    </div>
                    <div id="structView" style="display:grid; grid-template-columns: repeat(4, 1fr); gap:5px;"></div>
                    <button class="dim" style="width:100%; margin-top: 15px;" onclick="doCmd('DOOM_DUMP_REQUEST')">LOG DEEP DUMP</button>
                </div>

                <div class="panel" style="border: 1px solid #44a; background: rgba(68,68,170,0.1);">
                    <div style="opacity: 0.7; border-bottom: 1px solid #333; margin-bottom: 10px; color:#adf;">STATS CALIBRATION</div>
                    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:5px; margin-bottom:10px;">
                        <div>
                            <label style="font-size:9px; color:#aaa;">KILLS %</label>
                            <input id="calKills" type="number" placeholder="100" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-size:9px; color:#aaa;">TIME (s)</label>
                            <input id="calTime" type="number" placeholder="60" style="width:100%;">
                        </div>
                    </div>
                    <button onclick="doCalibrate()" style="width:100%;">FIND STATS</button>
                    <div id="calResult" style="margin-top:10px; font-size:9px; font-family:monospace; color:#4f4; white-space:pre-wrap;"></div>
                </div>
            </div>

            <!-- TAB 4: CHEATS -->
            <div id="view-4" class="view">
                <div class="panel">
                    <div style="opacity: 0.7; border-bottom: 1px solid #333; margin-bottom: 10px; color:#fa4;">CLASSIC CODES</div>
                    <div style="display:flex; gap:5px;">
                         <button onclick="doCmd('DOOM_SEND_KEYS', { keys: 'iddqd' })" style="flex:1; font-size:9px;">GOD MODE</button>
                         <button onclick="doCmd('DOOM_SEND_KEYS', { keys: 'idkfa' })" style="flex:1; font-size:9px;">FULL KIT</button>
                         <button onclick="doCmd('DOOM_SEND_KEYS', { keys: 'idclip' })" style="flex:1; font-size:9px;">GHOST</button>
                    </div>
                </div>
            </div>

            <script>
                // Injected IDs
                const MAIN_WIN_ID = ${mainWinId};
                const MAIN_VC_ID = ${mainVcId};

                // Visual Logger

                function log(msg) {
                    if (msg.includes('LINK') || msg.includes('DATA') || msg.includes('OFFLINE')) {
                        const el = document.getElementById('status');
                        if (el) el.innerText = msg;
                    }
                    console.log('[DebugWin]', msg);
                    const logDiv = document.getElementById('debug-log');
                    if (logDiv) {
                        const line = document.createElement('div');
                        line.innerText = msg;
                        logDiv.appendChild(line);
                        logDiv.scrollTop = logDiv.scrollHeight;
                    }
                }

                let ipcRenderer;
                
                try {
                    log('JS START - Init...');
                } catch(e) {}

                window.onerror = function(msg, url, line) {
                   log('ERR: ' + msg + ' @ ' + line);
                   return false;
                };

                window.onload = function() {
                    log('Window Loaded. Checking Electron...');
                    try { 
                        // Try multiple ways to get electron
                        let electron;
                        if (window.require) {
                             log('Using window.require');
                             electron = window.require('electron');
                        } else {
                             log('Using global require');
                             electron = require('electron');
                        }

                        if (!electron) throw new Error('Electron module null');
                        
                        ipcRenderer = electron.ipcRenderer;
                        
                        if (ipcRenderer) {
                            log('LINK: DIRECT (ipcMain) - ESTABLISHING...');
                            document.getElementById('status').style.color = '#4f4';

                            // Listen for sync
                            ipcRenderer.on('DOOM_MEMORY_SYNC', function(e, data) {
                                 // First sync success
                                 if (document.getElementById('status').innerText.includes('WAITING') || 
                                     document.getElementById('status').innerText.includes('CONNECTING') ||
                                     document.getElementById('status').innerText.includes('ESTABLISHING')) {
                                     log('DATA RECEIVED');
                                     document.getElementById('status').innerText = 'LINK ESTABLISHED';
                                 }
                                 handleUpdate(data);
                            });

                            // Send initial ping AFTER ipcRenderer is ready
                            doCmd('DOOM_PING', { timestamp: Date.now() });

                            // Add scrolling to Inspector
                            const inspView = el('view-1');
                            if (inspView) {
                                inspView.addEventListener('wheel', function(e) {
                                    // Don't intercept scroll if user is interacting with an input
                                    if (e.target.tagName === 'INPUT') return;
                                    
                                    e.preventDefault();
                                    const delta = e.deltaY > 0 ? 16 : -16;
                                    movePage(delta);
                                }, { passive: false });
                            }
                        } else {
                            throw new Error('ipcRenderer null');
                        }

                    } catch(e) { 
                        console.error('IPC Inop:', e); 
                        log('OFFLINE: ' + e.message);
                        document.getElementById('status').style.color = '#f44';
                    }
                };

                const el = function(id) { return document.getElementById(id); };
                window.doCmd = function(type, args = {}) {
                    log('CMD: ' + type);
                    const payload = { type, ...args, protocol: 'DOOM_IPC', source: 'DOOM_TERMINAL' };
                    
                    // Standard Electron IPC
                    if (ipcRenderer) {
                        try { 
                            ipcRenderer.send('DOOM_COMMAND', payload); 
                        } catch(e) { log('IPC Err: ' + e.message); }
                    }
                    
                    // Fallback: Opener
                    if (window.opener) {
                        try { window.opener.postMessage(payload, '*'); } catch(e) {}
                    }
                    
                    // Feedback
                    const btn = (window.event && window.event.target) ? window.event.target : null;
                    if (btn && btn.tagName === 'BUTTON') {
                        const oldC = btn.style.backgroundColor;
                        btn.style.backgroundColor = '#4f4';
                        setTimeout(function() { btn.style.backgroundColor = ''; }, 200);
                    }
                }

                window.doHunt = function(type) { doCmd('DOOM_HUNT', { bitType: type, value: el('huntVal').value }); }
                window.switchTab = function(n) {
                    document.querySelectorAll('.tab').forEach(function(t, i) { t.classList.toggle('active', i===n); });
                    document.querySelectorAll('.view').forEach(function(v, i) { v.classList.toggle('active', i===n); });
                }
                window.doInspect = function(addr) { 
                    window.currentBase = addr;
                    doCmd('DOOM_INSPECT_PAGE', { offset: addr }); 
                    switchTab(1); 
                }
                window.gotoAddr = function() {
                    const val = el('inspectAddr').value;
                    const addr = val.startsWith('0x') ? parseInt(val, 16) : parseInt(val);
                    window.currentBase = addr;
                    doCmd('DOOM_INSPECT_PAGE', { offset: addr });
                }
                let scrollTimeout = null;
                window.movePage = function(delta) { 
                    if (window.currentBase === undefined) window.currentBase = 0;
                    let nextBase = window.currentBase + delta;
                    if (nextBase < 0) nextBase = 0;
                    window.currentBase = nextBase;

                    // Optimistic UI: Update address label immediately
                    const addrLabel = el('currPage');
                    if (addrLabel) addrLabel.innerText = '0x' + window.currentBase.toString(16).toUpperCase() + '...';
                    
                    // Visual feedback: Dim view while loading
                    const view = el('hexView');
                    if (view) view.style.opacity = '0.4';

                    if (scrollTimeout) clearTimeout(scrollTimeout);
                    scrollTimeout = setTimeout(function() {
                        doCmd('DOOM_INSPECT_PAGE', { offset: window.currentBase });
                    }, 40);
                }
                window.addWatch = function() {
                    const addrVal = el('watchAddr').value;
                    const addr = addrVal.startsWith('0x') ? parseInt(addrVal, 16) : parseInt(addrVal);
                    const label = el('watchLabel').value;
                    doCmd('DOOM_WATCH_ADD', { address: addr, bitType: el('watchType').value, label: label });
                }
                window.removeWatch = function(addr) { doCmd('DOOM_WATCH_REMOVE', { address: addr }); }
                window.doFreeze = function(addr, val, type, enabled) {
                    doCmd('DOOM_FREEZE', { address: addr, value: val, bitType: type, enabled: enabled });
                }
                window.commitEdit = function() {
                    doCmd('DOOM_MEMORY_WRITE', { 
                        address: window.targetEditAddr, 
                        value: el('editVal').value, 
                        bitType: el('editType').value 
                    });
                }
                window.startEdit = function(addr) {
                    window.targetEditAddr = addr;
                    const panel = el('editPanel');
                    
                    // Populate Data Inspector
                    if (window.lastInspectData && window.lastInspectBase !== undefined) {
                        const offset = addr - window.lastInspectBase;
                        if (offset >= 0 && offset < window.lastInspectData.length) {
                             const data = window.lastInspectData;
                             const u8 = data[offset];
                             const i8 = (u8 << 24) >> 24;
                             
                             el('valU8').innerText = u8 + ' (0x' + u8.toString(16).padStart(2,'0') + ')';
                             el('valI8').innerText = i8;
                             el('valAscii').innerText = (u8 > 31 && u8 < 127) ? String.fromCharCode(u8) : '.';

                             // Int16
                             if (offset + 1 < data.length) {
                                 const i16 = data[offset] | (data[offset+1] << 8);
                                 const s16 = (i16 << 16) >> 16;
                                 el('valI16').innerText = s16;
                             } else el('valI16').innerText = '-';

                             // Int32
                             if (offset + 3 < data.length) {
                                 const i32 = data[offset] | (data[offset+1] << 8) | (data[offset+2] << 16) | (data[offset+3] << 24);
                                 el('valI32').innerText = i32;
                             } else el('valI32').innerText = '-';
                        }
                    }

                    panel.style.display = 'block';
                    el('editAddr').innerText = '0x' + addr.toString(16);
                    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
                };

                window.doQuickSearch = function() {
                    const val = el('quickSearchVal').value;
                    if (!val) return;
                    // Trigger hunt, but we want to auto-navigate. 
                    // reusing the generic hunt logic for now, user can click matches.
                    // Ideally we'd have a 'FIND_FIRST' command but DOOM_HUNT is what we have.
                    // We'll switch to Hunter tab automatically to show results.
                    switchTab(0);
                    el('huntVal').value = val; // Sync with hunter input
                    doCmd('DOOM_HUNT', { bitType: 'Int32', value: val });
                };

                function renderHex(base, data) {
                    // Cache data for inspector
                    window.lastInspectBase = base;
                    window.lastInspectData = data;
                    const addrLabel = el('currPage');
                    if (addrLabel) addrLabel.innerText = '0x' + base.toString(16).toUpperCase();
                    
                    const view = el('hexView');
                    if (view) view.style.opacity = '1';

                    let html = '';
                    const len = data.length;
                    for(let i = 0; i < len; i += 16) {
                        const rowOffset = base + i;
                        let hexStr = '', asciiStr = '';
                        
                        for(let j = 0; j < 16; j++) {
                            const b = data[i+j];
                            if (b === undefined) break;
                            const addr = rowOffset + j;
                            hexStr += '<span class="byte" onclick="startEdit(' + addr + ')">' + b.toString(16).padStart(2, '0') + '</span> ';
                            asciiStr += (b > 31 && b < 127) ? String.fromCharCode(b) : '.';
                        }
                        
                        html += '<div class="hex-row">' +
                            '<div class="hex-addr">0x' + rowOffset.toString(16) + '</div>' +
                            '<div class="hex-bytes">' + hexStr + '</div>' +
                            '<div class="hex-ascii">' + asciiStr + '</div>' +
                        '</div>';
                    }
                    view.innerHTML = html;
                }

                function renderStruct(hbBase, memSlice) {
                    let html = '';
                    for(let i=0; i<40; i++) {
                        const val = memSlice[i] ?? '-';
                        html += '<div style="background:rgba(0,0,0,0.2); border:1px solid '+(val!==0?'rgba(79,255,79,0.2)':'#222')+'; padding:4px; text-align:center; border-radius:4px;">' +
                                '<div style="font-size:7px; opacity:0.3">Hb+'+i+'</div><div style="font-size:10px; font-weight:bold; color:'+(val!==0?'#4f4':'#888')+'">'+val+'</div></div>';
                    }
                    el('structView').innerHTML = html;
                }

                function handleUpdate(raw) {
                    // UNWRAP
                    const data = (raw && raw.data && raw.data.type === 'DOOM_MEMORY_SYNC') ? raw.data : (raw || {});
                    if (data.type !== 'DOOM_MEMORY_SYNC') return;

                    if (data.scannerStatus) el('scanner-status').innerText = 'Scanner: ' + data.scannerStatus;

                    if (data.hunter) {
                        const hunter = data.hunter;
                        const panel = el('matchesPanel');
                        const list = el('matches');
                        
                        if (hunter.matches && hunter.matches.length > 0) {
                            panel.style.display = 'block';
                            const hbBase = data.hbBase;
                            list.innerHTML = hunter.matches.map(function(m) {
                                const relStr = hbBase ? ('Hb+' + Math.floor((m.addr - hbBase) / 4)) : '<span style="opacity:0.5">LEARNING...</span>';
                                return '<div class="match-row" onclick="doInspect(' + m.addr + ')">' +
                                    '<code>0x' + m.addr.toString(16) + '</code>' +
                                    '<span style="color:#a076f9; font-size:9px; margin-left:8px;">' + relStr + '</span>' +
                                    '<span style="flex:1; text-align:right; font-weight:bold; color:#4f4; margin-right:8px;">' + m.val + '</span>' +
                                    '<button style="padding:2px 5px; font-size:9px; background:#6441a5;" onclick="event.stopPropagation(); startEdit(' + m.addr + ')">CHANGE</button>' +
                                    '</div>';
                            }).join('');
                        } else {
                            panel.style.display = 'block';
                            const msg = (hunter.lastTarget !== null && hunter.lastTarget !== undefined) 
                                ? 'No matches found for ' + hunter.lastTarget 
                                : 'Perform a search to see matches.';
                            list.innerHTML = '<div style="opacity:0.5; text-align:center; padding:10px;">' + msg + '</div>';
                        }
                    }

                    if (data.inspect) {
                        window.currentBase = data.inspect.base;
                        renderHex(data.inspect.base, data.inspect.data);
                    }
                    if (data.calibrationMsg) el('calResult').innerText = data.calibrationMsg;
                    if (data.watchValues) {
                        el('watchlist').innerHTML = data.watchValues.map(function(w) {
                            return '<div class="watch-item" style="padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.05)">' +
                                '<div style="flex:1">' +
                                    '<div style="font-size:10px; font-weight:bold; color:#a076f9">' + (w.label || '0x'+w.addr.toString(16)) + '</div>' +
                                    '<div style="font-size:8px; opacity:0.4">0x'+w.addr.toString(16)+' | '+w.type+'</div>' +
                                '</div>' +
                                '<div class="watch-val" style="font-family:monospace; font-weight:bold; color:#4f4; min-width:60px; text-align:right; margin-right:10px;">'+w.val+'</div>' +
                                '<button class="dim" style="padding:2px 5px; font-size:9px" onclick="removeWatch('+w.addr+')">X</button>' +
                            '</div>';
                        }).join('');
                    }
                    if (data.structSlice) renderStruct(data.hbBase, data.structSlice);
                }

                window.doCalibrate = function() {
                    const k = el('calKills').value, t = el('calTime').value;
                    if(!k || !t) return alert('Enter Kills% and Time');
                    el('calResult').innerText = 'Scanning...';
                    doCmd('DOOM_CALIBRATE_STATS', { kills: parseInt(k), time: parseInt(t) });
                }

                window.addEventListener('message', function(e) {
                    if (e.data && e.data.protocol === 'DOOM_IPC_ACK') {
                            console.log('[Terminal] Handshake confirmed');
                    }
                    handleUpdate(e.data);
                });
            </script>
        </body>
        </html>
    `;

    if (target.loadURL) {
        const loadPath = writeTempHtml(html);
        if (loadPath) target.loadURL(loadPath);
        else target.loadURL('data:text/html;base64,' + btoa(unescape(encodeURIComponent(html))));
    } else {
        target.document.write(html);
    }
}

return { openDebugWindow };
