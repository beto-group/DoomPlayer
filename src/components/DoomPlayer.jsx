/**
 * DoomPlayer component that initializes and runs the custom WASM engine
 * 
 * Credits: This code was adapted from CodePen / retro-wasm / JS-DOS project patterns.
 */
function DoomPlayer({ assetManager, styles, ScreenModeHelper, folderPath, openDebugWindow, useDoomScanner }) {
    const { useEffect, useRef, useState, useCallback } = dc;
    const canvasRef = useRef(null);
    const containerRef = useRef(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(true);
    const [screenMode, setScreenMode] = useState('fullTab');

    // Extracted Hook (manages scanner, scores, stats)
    const engineRef = useRef({
        memory: null,
        instance: null,
        loopId: null
    });

    const {
        scannerStatus,
        scores,
        captureNotice,
        showCaptureNotice,
        triggerStatCapture,
        handleHunt,
        handleTakeBaseline,
        handleCompareBaseline,
        handleFilter,
        handleFreeze,
        handleCalibrate,
        memoryScannerRef,
        debugData
    } = useDoomScanner(engineRef, folderPath, !loading);

    // Initial hunter state for sync/diagnostics
    if (!window.doomHunter) {
        window.doomHunter = {
            baseline: null,
            matches: [],
            lastTarget: null
        };
    }

    const [externalWindowId, setExternalWindowId] = useState(null);
    const [hunterValue, setHunterValue] = useState('');
    const [, forceUpdate] = useState({});
    const [inspectOffset, setInspectOffset] = useState(null);

    // Refs
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [isFocused, setIsFocused] = useState(true);
    const [isDebugging, setIsDebugging] = useState(false);
    const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
    const activeKeysRef = useRef(new Set());
    const shufflingFocusRef = useRef(false);
    const isFocusedRef = useRef(true);
    const isDebuggingRef = useRef(false);
    const isLeaderboardOpenRef = useRef(false);

    useEffect(function() {
        isFocusedRef.current = isFocused && !isLeaderboardOpen;
        isDebuggingRef.current = isDebugging;
        isLeaderboardOpenRef.current = isLeaderboardOpen;
    }, [isFocused, isLeaderboardOpen, isDebugging]);

    // Sync isDebugging with externalWindowId (keep it true while window exists)
    useEffect(function() {
        if (externalWindowId) {
            setIsDebugging(true);
        }
    }, [externalWindowId]);

    // Unified focus strategy (managed via effects)

    useEffect(function() {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const doom_screen_width = 320 * 2;
        const doom_screen_height = 200 * 2;

        // Set canvas dimensions
        canvas.width = doom_screen_width;
        canvas.height = doom_screen_height;

        // Music setup
        const audio = new Audio('https://ia800501.us.archive.org/27/items/doom-ost/01.%20At%20Doom%27s%20Gate.mp3');
        audio.loop = true;
        audio.volume = 0.3;

        function startMusic() {
            audio.play().catch(function(e) { console.warn('[Doom] Music autoplay blocked or failed:', e); });
        }

        // Sound FX setup
        const sfxCache = {};
        function playSfx(name) {
            const soundName = name.toLowerCase().trim();
            if (!sfxCache[soundName]) {
                sfxCache[soundName] = new Audio(`https://ia800501.us.archive.org/27/items/doom-sfx/${soundName}.mp3`);
            }
            const s = sfxCache[soundName].cloneNode();
            s.volume = 0.4;
            s.play().catch(function() { });
        }

        async function initWasm() {
            try {
                const memory = new WebAssembly.Memory({ initial: 108 });
                engineRef.current.memory = memory;

                const importObject = {
                    js: {
                        js_console_log: function(offset, length) {
                            // const str = readWasmString(memory, offset, length);
                            // console.log('[Doom]', str);
                        },
                        js_stdout: function(offset, length) {
                            // const str = readWasmString(memory, offset, length);
                            // console.log('[Doom Stdout]', str);
                        },
                        js_stderr: function(offset, length) {
                            const text = readWasmString(memory, offset, length);

                            // Trigger stat capture on intermission sound
                            if (text.includes('barexp')) {
                                console.log('[Doom] Intermission detected via sound!');
                                triggerStatCapture();
                            }

                            // INTERCEPT SOUND CALLS
                            if (text.includes('S_StartSoundAtVolume:')) {
                                const parts = text.split(':');
                                if (parts[1]) {
                                    const soundName = parts[1].split(' ')[1]; // Get 'dspistol' from ' dspistol at 127'
                                    if (soundName) playSfx(soundName);
                                }
                                return;
                            }

                            if (text.includes('S_StartSoundAtVolume') ||
                                text.includes('S_Init') ||
                                text.includes('S_StartMusic')) return; // Filter spam
                            console.error(`[Doom Engine]`, text);
                        },
                        js_milliseconds_since_start: function() { return performance.now(); },
                        js_draw_screen: function(ptr) {
                            const doom_screen = new Uint8ClampedArray(memory.buffer, ptr, doom_screen_width * doom_screen_height * 4);
                            const render_screen = new ImageData(doom_screen, doom_screen_width, doom_screen_height);
                            const ctx = canvas.getContext('2d');
                            ctx.putImageData(render_screen, 0, 0);
                        },
                    },
                    env: {
                        memory: memory
                    }
                };

                const wasmUrl = assetManager.getAssetUrl('doom.wasm');
                const response = await fetch(wasmUrl);
                const buffer = await response.arrayBuffer();
                const obj = await WebAssembly.instantiate(buffer, importObject);

                engineRef.current.instance = obj.instance;
                setLoading(false);

                // Initialize Doom
                obj.instance.exports.main();
                startMusic();

                // Main game loop
                function step() {
                    if (!engineRef.current.instance) return;
                    obj.instance.exports.doom_loop_step();
                    engineRef.current.loopId = window.requestAnimationFrame(step);
                }
                engineRef.current.loopId = window.requestAnimationFrame(step);

            } catch (e) {
                console.error('[Doom Engine] Initialization failed:', e);
                setError(e.message);
                setLoading(false);
            }
        }

        initWasm();

        return function() {
            if (engineRef.current.loopId) window.cancelAnimationFrame(engineRef.current.loopId);
            engineRef.current.instance = null;
            audio.pause();
            audio.src = '';
        };
    }, [assetManager, triggerStatCapture]);

    useEffect(function() {
        // GLOBAL CAPTURE BLOCKER (Advanced isolation)
        function aggressiveBlocker(e) {
            if (!isFocusedRef.current) return;

            // Check if this is a game key
            const code = doomKeyCode(e.keyCode);
            const isGameKey = e.keyCode === 27 || // Escape
                e.keyCode === 9 || // Tab
                code !== e.keyCode || // Mapped keys (WASD, etc)
                (e.keyCode >= 48 && e.keyCode <= 57) || // Number keys (0-9) for weapons
                [37, 38, 39, 40, 17, 32, 13, 90, 88, 16, 65, 68, 87, 83].includes(e.keyCode);

            if (isGameKey) {
                // TRIPLE KILL: perfectly isolate from Obsidian
                e.stopPropagation();
                e.stopImmediatePropagation();
                e.preventDefault();

                if (engineRef.current.instance) {
                    const eventType = e.type === 'keydown' ? 0 : 1;

                    if (e.type === 'keydown') {
                        // Only send KeyDown if this action isn't already active from another key
                        const isAlreadyActive = Array.from(activeKeysRef.current).some(function(k) { return doomKeyCode(k) === code; });
                        activeKeysRef.current.add(e.keyCode);
                        if (!isAlreadyActive) {
                            engineRef.current.instance.exports.add_browser_event(0, code);
                        }
                    } else {
                        activeKeysRef.current.delete(e.keyCode);
                        // Only send KeyUp if no other physical keys for this action are still held
                        const stillActive = Array.from(activeKeysRef.current).some(function(k) { return doomKeyCode(k) === code; });
                        if (!stillActive) {
                            engineRef.current.instance.exports.add_browser_event(1, code);
                        }
                    }
                }
                return false;
            }
        }

        window.addEventListener('keydown', aggressiveBlocker, { capture: true });
        window.addEventListener('keyup', aggressiveBlocker, { capture: true });

        return function() {
            window.removeEventListener('keydown', aggressiveBlocker, { capture: true });
            window.removeEventListener('keyup', aggressiveBlocker, { capture: true });
        };
    }, []);

    function handleFocus(e) {
        setIsFocused(true);
    }

    function handleHardBlur() {
        console.log(`[Doom Focus] Hard Blur Triggered! Debugging: ${isDebuggingRef.current}, Leaderboard: ${isLeaderboardOpenRef.current}`);

        // Robust check for Electron environment
        let isFocusInDebugWindow = false;
        try {
            const remote = window.require ? window.require('@electron/remote') : require('@electron/remote');
            const focusedWin = remote.BrowserWindow.getFocusedWindow();
            if (focusedWin && externalWindowId && focusedWin.id === externalWindowId) {
                console.log('[Doom Focus] Focus shifted to Debug Window - suppressing pause.');
                isFocusInDebugWindow = true;
            }
        } catch (e) { }

        setIsFocused(false);
        if (!engineRef.current.instance) return;

        // Release all active keys to prevent "stuck" movement
        activeKeysRef.current.forEach(function(keyCode) {
            const code = doomKeyCode(keyCode);
            engineRef.current.instance.exports.add_browser_event(1 /*KeyUp*/, code);
        });
        activeKeysRef.current.clear();

        // Auto-pause ONLY if not debugging, checking leaderboard, or focus moved to debug window
        if (!isDebuggingRef.current && !isLeaderboardOpenRef.current && !isFocusInDebugWindow) {
            console.log('[Doom Focus] PAUSING GAME (Sending Escape)');
            const ESC_CODE = 27;
            engineRef.current.instance.exports.add_browser_event(0 /*KeyDown*/, ESC_CODE);
            engineRef.current.instance.exports.add_browser_event(1 /*KeyUp*/, ESC_CODE);
        } else {
            console.log('[Doom Focus] PAUSE SKIPPED (User is debugging/interacting/in debug window)');
        }
    }

    useEffect(function() {
        function handleWindowBlur() {
            handleHardBlur();
        }

        function handleDocumentClick(e) {
            // If shuffling DOM, don't trigger blur
            if (shufflingFocusRef.current) return;

            const isInside = containerRef.current && containerRef.current.contains(e.target);
            if (isInside) {
                // If clicking inside while blurred, refocus
                if (!isFocused) {
                    handleFocus();
                }
            } else {
                // Clicked outside!
                if (isFocused) {
                    handleHardBlur();
                }
            }
        }

        window.addEventListener('blur', handleWindowBlur);
        document.addEventListener('mousedown', handleDocumentClick, { capture: true });

        return function() {
            window.removeEventListener('blur', handleWindowBlur);
            document.removeEventListener('mousedown', handleDocumentClick, { capture: true });
        };
    }, [isFocused]);

    // --- IPC & CROSS-WINDOW SYNC ---
    // Initial hunter state for sync/diagnostics
    if (!window.doomHunter) {
        window.doomHunter = {
            baseline: null,
            matches: [],
            lastTarget: null,
            watchlist: []
        };
    }

    function handleSendKeys(keys) {
        if (!engineRef.current.instance) return;
        const chars = keys.split('');
        chars.forEach(function(char, i) {
            const lower = char.toLowerCase();
            const code = lower.charCodeAt(0);
            setTimeout(function() {
                engineRef.current.instance.exports.add_browser_event(0 /*KeyDown*/, code);
                setTimeout(function() {
                    engineRef.current.instance.exports.add_browser_event(1 /*KeyUp*/, code);
                }, 50);
            }, i * 150);
        });
    }

    useEffect(function() {
        let ipcRenderer;
        let remote;
        try {
            const electron = window.require ? window.require('electron') : require('electron');
            ipcRenderer = electron.ipcRenderer;
            remote = window.require ? window.require('@electron/remote') : require('@electron/remote');
        } catch (e) { }

        function handleCommand(data) {
            if (data.type === 'DOOM_HUNT') handleHunt(data.bitType, data.value);
            if (data.type === 'DOOM_HUNT_FILTER') handleFilter(data.value);
            if (data.type === 'DOOM_BASELINE') handleTakeBaseline();
            if (data.type === 'DOOM_COMPARE') handleCompareBaseline(hunterValue);
            if (data.type === 'DOOM_WATCH_ADD') handleWatchAdd(data.address, data.bitType, data.label);
            if (data.type === 'DOOM_WATCH_REMOVE') handleWatchRemove(data.address);
            if (data.type === 'DOOM_INSPECT_PAGE') setInspectOffset(data.offset);
            if (data.type === 'DOOM_MEMORY_WRITE') handleMemoryWrite(data.address, data.value, data.bitType);
            if (data.type === 'DOOM_FREEZE') handleFreeze(data.address, data.value, data.bitType, data.enabled);
            if (data.type === 'DOOM_SEND_KEYS') handleSendKeys(data.keys);
            if (data.type === 'DOOM_CALIBRATE_STATS') handleCalibrate(data.kills, data.time);
            if (data.type === 'DOOM_DUMP_REQUEST') handleSaveScore();
            if (data.type === 'DOOM_PING') {
                // console.log('[Doom] Terminal PING received');
            }
        }

        // --- UNIVERSAL IPC HANDLER (The ViewsControl Pattern) ---
        let cleanupIpc = function() { };

        try {
            const electron = window.require ? window.require('electron') : require('electron');
            const remote = window.require ? window.require('@electron/remote') : require('@electron/remote');

            // Standard renderer-to-renderer listener
            if (electron.ipcRenderer) {
                function onIpcMsg(event, data) {
                    if (data && (data.protocol === 'DOOM_IPC' || data.type?.startsWith('DOOM_'))) {
                        handleCommand(data);
                    }
                }
                electron.ipcRenderer.on('DOOM_COMMAND', onIpcMsg);
                cleanupIpc = function() {
                    try { electron.ipcRenderer.removeListener('DOOM_COMMAND', onIpcMsg); } catch (e) { }
                };
            }

            // Also listen to Main process routing if needed
            const ipcMain = remote.ipcMain || (remote.require ? remote.require('electron').ipcMain : null);
            if (ipcMain) {
                const onDoomCmd = function(event, data) { handleCommand(data); };
                ipcMain.on('DOOM_COMMAND', onDoomCmd);
                const prevCleanup = cleanupIpc;
                cleanupIpc = function() {
                    prevCleanup();
                    try { ipcMain.removeListener('DOOM_COMMAND', onDoomCmd); } catch (e) { }
                };
            }
        } catch (e) {
            console.warn('[Doom] Failed to hook ipcMain:', e);
        }

        // Fallback for same-window testing
        function browserHandler(e) {
            if (e.data && e.data.protocol === 'DOOM_IPC') handleCommand(e.data);
        }
        window.addEventListener('message', browserHandler);

        const syncInterval = setInterval(function() {
            if (!externalWindowId) return;

            try {
                let win = null;
                if (remote) {
                    win = remote.BrowserWindow.fromId(externalWindowId);
                    if (!win || win.isDestroyed()) {
                        setExternalWindowId(null);
                        return;
                    }
                }
                if (!win) return;

                if (engineRef.current.memory) {
                    const view = new Int32Array(engineRef.current.memory.buffer);
                    const mem8 = new Uint8Array(engineRef.current.memory.buffer);
                    const hbBase = memoryScannerRef.current.gameticAddr || 0;

                    const inspectBase = inspectOffset !== null ? inspectOffset : hbBase;
                    const inspectSlice = Array.from(mem8.slice(inspectBase, inspectBase + 256));

                    const watches = window.doomHunter?.watchlist || [];
                    const watchValues = watches.map(function(w) {
                        let val = 0;
                        try {
                            if (w.type === 'Int32') val = view[w.addr / 4];
                            else if (w.type === 'Int16') val = new Int16Array(engineRef.current.memory.buffer)[w.addr / 2];
                            else val = mem8[w.addr];
                        } catch (e) { }
                        return { ...w, val };
                    });

                    const payload = JSON.parse(JSON.stringify({
                        type: 'DOOM_MEMORY_SYNC',
                        hbBase: hbBase,
                        scannerStatus: String(scannerStatus),
                        scores: scores,
                        hunter: {
                            baselineActive: !!window.doomHunter?.baseline,
                            matches: (window.doomHunter?.matches || []).map(function(m) {
                                const type = window.doomHunter?.lastType || 'Int32';
                                let val = 0;
                                try {
                                    if (type === 'Int32') val = view[m / 4];
                                    else if (type === 'Int16') val = new Int16Array(engineRef.current.memory.buffer)[m / 2];
                                    else val = new Uint8Array(engineRef.current.memory.buffer)[m];
                                } catch (e) { }
                                return { addr: m, val };
                            }),
                            lastTarget: window.doomHunter?.lastTarget
                        },
                        watchValues: watchValues,
                        inspect: {
                            base: inspectBase,
                            data: inspectSlice
                        },
                        structSlice: Array.from(view.slice(hbBase / 4, hbBase / 4 + 40))
                    }));

                    win.webContents.send('DOOM_MEMORY_SYNC', payload);
                }
            } catch (e) {
                console.warn('[Doom Sync] Loop error:', e);
            }
        }, 200);

        // --- LINK DOOM HUNTER TO IPC ---
        function sendToDebugWindow(msg) {
            if (remote && externalWindowId) {
                try {
                    const win = remote.BrowserWindow.fromId(externalWindowId);
                    if (win && !win.isDestroyed()) {
                        win.webContents.send('DOOM_MEMORY_SYNC', {
                            type: 'DOOM_MEMORY_SYNC',
                            ...msg
                        });
                    }
                } catch (e) { }
            }
        }
        if (window.doomHunter) {
            window.doomHunter.sendToUI = sendToDebugWindow;

            // Ensure Default Stats are in Watchlist
            if (!window.doomHunter.watchlist) window.doomHunter.watchlist = [];
            const defaults = [
                { addr: 0x6532ac, type: 'Int32', label: 'TIME' },
                { addr: 0x653280, type: 'Int32', label: 'KILL' },
                { addr: 0x653270, type: 'Int32', label: 'ITEM' },
                { addr: 0x6532a8, type: 'Int32', label: 'PAR' },
                { addr: 0x653260, type: 'Int32', label: 'SECRET' }
            ];
            defaults.forEach(function(d) {
                if (!window.doomHunter.watchlist.some(function(w) { return w.addr === d.addr; })) {
                    window.doomHunter.watchlist.push(d);
                }
            });
        }

        return function() {
            clearInterval(syncInterval);
            window.removeEventListener('message', browserHandler);
            cleanupIpc();
            if (window.doomHunter) window.doomHunter.sendToUI = null;
        };
    }, [externalWindowId, scannerStatus, scores, inspectOffset]);

    async function handleSaveScore() {
        if (!engineRef.current.memory || !memoryScannerRef.current.gameticAddr) {
            console.log('[Doom Debug] Cannot dump - Gametic not found yet.');
            return;
        }

        const view = new Int32Array(engineRef.current.memory.buffer);
        const baseIdx = memoryScannerRef.current.gameticAddr / 4;
        const range = 300; // Expanded to find distant stats

        console.log('--- DOOM MEMORY DUMP (Gametic +/- 300) ---');
        let dump = {};
        for (let i = -range; i <= range; i++) {
            const val = view[baseIdx + i];
            if (val !== 0) dump[i] = val; // Only log non-zero for clarity
        }
        console.log(dump);
        console.log('-----------------------------------------');
        showCaptureNotice('DUMPED (SEE CONSOLE)');
    }

    function handleWatchAdd(addr, type, label = '') {
        if (!window.doomHunter.watchlist) window.doomHunter.watchlist = [];
        // Prevent duplicates
        if (window.doomHunter.watchlist.some(function(w) { return w.addr === addr; })) return;
        window.doomHunter.watchlist.push({ addr, type, label });
        forceUpdate({});
    }

    function handleWatchRemove(addr) {
        if (!window.doomHunter.watchlist) return;
        window.doomHunter.watchlist = window.doomHunter.watchlist.filter(function(w) { return w.addr !== addr; });
        forceUpdate({});
    }

    function handleMemoryWrite(address, value, type) {
        if (!engineRef.current.memory) return;
        const buffer = engineRef.current.memory.buffer;
        try {
            const addr = parseInt(address);
            const val = parseInt(value);
            console.log(`[Doom Memory] WRITE REQ: 0x${addr.toString(16)} = ${val} (${type})`);

            if (type === 'Int32') new Int32Array(buffer)[addr / 4] = val;
            else if (type === 'Int16') new Int16Array(buffer)[addr / 2] = val;
            else new Uint8Array(buffer)[addr] = val;

            console.log(`[Doom Memory] WRITE SUCCESS: 0x${addr.toString(16)} now reads ${new Int32Array(buffer)[addr / 4]}`);
            showCaptureNotice('MEM WRITE OK');
        } catch (e) {
            console.error('[Doom Memory] Write failed:', e);
        }
    }

    function toggleScreenMode(mode) {
        shufflingFocusRef.current = true;
        setTimeout(function() { shufflingFocusRef.current = false; }, 500);
        setScreenMode(mode);
    }

    return (
        <div
            ref={containerRef}
            style={{ ...styles.container, position: 'relative', backgroundColor: '#000' }}
            onFocus={handleFocus}
            tabIndex="0"
        >
            <ScreenModeHelper
                containerRef={containerRef}
                styles={styles}
                onModeChange={toggleScreenMode}
                onOpenDebug={function() {
                    console.log('[Doom Debug] User requested Debug Window');
                    isDebuggingRef.current = true; // FORCE IMMEDIATE UPDATE
                    setIsDebugging(true);
                    openDebugWindow(setExternalWindowId, folderPath);
                }}
                onOpenLeaderboard={function() {
                    console.log('[Doom Debug] User opened Leaderboard');
                    isLeaderboardOpenRef.current = true; // FORCE IMMEDIATE UPDATE
                    toggleScreenMode('leaderboard');
                    setIsLeaderboardOpen(true);
                }}
            />

            {/* Leaderboard Modal */}
            {isLeaderboardOpen && (
                <div style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: 'rgb(10, 10, 15)', // fully opaque background
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 10001,
                    backdropFilter: 'none',
                    fontFamily: '"Outfit", "Inter", sans-serif',
                }}>
                    <div style={{
                        width: '90%',
                        maxWidth: '800px',
                        height: '80%',
                        maxHeight: '600px',
                        backgroundColor: '#1a1a20',
                        border: '1px solid #4ade80',
                        borderRadius: '8px',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden',
                        boxShadow: '0 0 40px rgba(74, 222, 128, 0.1)',
                    }}>
                        {/* Header */}
                        <div style={{
                            padding: '20px 30px',
                            borderBottom: '1px solid rgba(74, 222, 128, 0.2)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            background: 'linear-gradient(90deg, rgba(74,222,128,0.05), transparent)'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                                <dc.Icon icon="trophy" style={{ color: '#4ade80', fontSize: '24px' }} />
                                <h2 style={{ margin: 0, color: '#fff', fontSize: '20px', letterSpacing: '1px' }}>LEADERBOARD</h2>
                            </div>
                            <button
                                onClick={function() { setIsLeaderboardOpen(false); }}
                                style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'rgba(255,255,255,0.6)',
                                    cursor: 'pointer',
                                    padding: '5px'
                                }}
                            >
                                <dc.Icon icon="x" />
                            </button>
                        </div>

                        {/* List */}
                        <div style={{ flex: 1, overflow: 'auto', padding: '0 0' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', color: '#ccc' }}>
                                <thead style={{ position: 'sticky', top: 0, background: '#1a1a20', zIndex: 1 }}>
                                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                                        <th style={{ padding: '15px 30px', textAlign: 'left', width: '60px' }}>#</th>
                                        <th style={{ padding: '15px', textAlign: 'left' }}>Level</th>
                                        <th style={{ padding: '15px', textAlign: 'right' }}>Kills</th>
                                        <th style={{ padding: '15px', textAlign: 'right' }}>Secrets</th>
                                        <th style={{ padding: '15px', textAlign: 'right' }}>Time</th>
                                        <th style={{ padding: '15px 30px', textAlign: 'right' }}>Date</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {scores && scores.length > 0 ? (
                                        scores.map(function(s, i) { return (
                                            <tr key={i} style={{
                                                borderBottom: '1px solid rgba(255,255,255,0.03)',
                                                backgroundColor: i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent'
                                            }}>
                                                <td style={{ padding: '12px 30px', color: i < 3 ? '#4ade80' : '#888', fontWeight: 'bold' }}>{i + 1}</td>
                                                <td style={{ padding: '12px 15px', color: '#fff' }}>{s.level || 'E1M1'}</td>
                                                <td style={{ padding: '12px 15px', textAlign: 'right', fontFamily: 'monospace' }}>{s.kills}%</td>
                                                <td style={{ padding: '12px 15px', textAlign: 'right', fontFamily: 'monospace' }}>{s.secrets}%</td>
                                                <td style={{ padding: '12px 15px', textAlign: 'right', fontFamily: 'monospace' }}>{s.time}s</td>
                                                <td style={{ padding: '12px 30px', textAlign: 'right', fontSize: '12px', opacity: 0.5 }}>
                                                    {new Date(s.timestamp).toLocaleDateString()}
                                                </td>
                                            </tr>
                                        ); })
                                    ) : (
                                        <tr>
                                            <td colSpan="6" style={{ padding: '50px', textAlign: 'center', opacity: 0.5 }}>
                                                No records found yet. Go slay some demons!
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        {/* Footer */}
                        <div style={{
                            padding: '15px 30px',
                            borderTop: '1px solid rgba(255,255,255,0.1)',
                            fontSize: '11px',
                            color: '#666',
                            display: 'flex',
                            justifyContent: 'space-between'
                        }}>
                            <span>LOCAL RECORDS (.datacore/doom/scores.json)</span>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                                <span>BETO NEXUS CONNECTED</span>
                                {debugData && debugData.length > 0 && (
                                    <div style={{
                                        marginTop: '10px',
                                        background: 'rgba(0,0,0,0.5)',
                                        padding: '10px',
                                        borderRadius: '4px',
                                        maxHeight: '100px',
                                        overflowY: 'auto',
                                        fontSize: '10px',
                                        fontFamily: 'monospace',
                                        textAlign: 'left',
                                        width: '100%',
                                        maxWidth: '400px'
                                    }}>
                                        <div style={{ color: '#aaa', marginBottom: '5px' }}>MEMORY DUMP (Gametic Neighborhood):</div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                                            {debugData.map(function(d, i) { return (
                                                <span key={i} style={{ color: d.value === 1 ? '#4ade80' : d.value === 3 ? '#a076f9' : '#555' }}>
                                                    {d.offset >= 0 ? '+' : ''}{d.offset}:{d.value}
                                                </span>
                                            ); })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {loading && !error && (
                <div style={styles.centeredContainer}>
                    <div style={styles.loadingSpinner}></div>
                    <p style={styles.text}>Initializing engine...</p>
                </div>
            )}

            {error ? (
                <div style={styles.card}>
                    <h2 style={styles.title}>Error</h2>
                    <p style={styles.errorText}>{error}</p>
                </div>
            ) : (
                <>
                    <canvas
                        ref={canvasRef}
                        tabIndex="0"
                        style={{
                            ...styles.canvas,
                            display: loading ? 'none' : 'block',
                            boxShadow: isFocused ? '0 0 30px rgba(160, 118, 249, 0.4)' : styles.canvas.boxShadow,
                            outline: 'none'
                        }}
                    />

                    {/* Focus Overlay */}
                    {!loading && !error && !isFocused && !isDebugging && (
                        <div
                            onClick={function(e) {
                                e.stopPropagation();
                                handleFocus();
                                if (containerRef.current) containerRef.current.focus();
                            }}
                            style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                background: 'rgba(0,0,0,0.6)',
                                backdropFilter: 'blur(4px)',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                zIndex: 10000,
                                color: '#a076f9',
                                gap: '15px',
                                borderRadius: styles.canvas.borderRadius
                            }}
                        >
                            <dc.Icon icon="mouse-pointer-2" style={{ fontSize: '32px' }} />
                            <span style={{ fontWeight: '600', letterSpacing: '1px' }}>CLICK TO RESUME ACTION</span>
                            <span style={{ fontSize: '11px', opacity: 0.6, color: '#fff' }}>Input is locked to game while active</span>
                        </div>
                    )}
                </>
            )}

            {!loading && !error && (
                <div style={{
                    position: 'absolute',
                    bottom: '24px',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    backgroundColor: 'rgba(10, 10, 20, 0.75)',
                    color: 'rgba(255, 255, 255, 0.9)',
                    padding: '10px 24px',
                    borderRadius: '24px',
                    fontSize: '10px',
                    fontFamily: '"Outfit", "Inter", sans-serif',
                    fontWeight: '700',
                    letterSpacing: '1.2px',
                    pointerEvents: 'none',
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                    border: '1px solid rgba(160, 118, 249, 0.3)',
                    display: 'flex',
                    gap: '20px',
                    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5), inset 0 0 10px rgba(160, 118, 249, 0.1)',
                    zIndex: 9998,
                    textTransform: 'uppercase'
                }}>
                    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span style={{ color: '#a076f9', opacity: 1 }}>WS / ↑↓</span>
                        <span style={{ opacity: 0.4 }}>MOVE</span>
                    </div>
                    <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.1)' }}></div>
                    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span style={{ color: '#a076f9', opacity: 1 }}>AD</span>
                        <span style={{ opacity: 0.4 }}>STRAFE</span>
                    </div>
                    <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.1)' }}></div>
                    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span style={{ color: '#a076f9', opacity: 1 }}>← →</span>
                        <span style={{ opacity: 0.4 }}>LOOK</span>
                    </div>
                    <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.1)' }}></div>
                    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span style={{ color: '#a076f9', opacity: 1 }}>Z / K / SHIFT</span>
                        <span style={{ opacity: 0.4 }}>FIRE</span>
                    </div>
                    <div style={{ width: '1px', height: '12px', background: 'rgba(255,255,255,0.1)' }}></div>
                    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                        <span style={{ color: '#a076f9', opacity: 1 }}>SPACE / L</span>
                        <span style={{ opacity: 0.4 }}>OPEN</span>
                    </div>
                </div>
            )}
        </div>
    );
}

// Helpers
function readWasmString(memory, offset, length) {
    const bytes = new Uint8Array(memory.buffer, offset, length);
    return new TextDecoder('utf8').decode(bytes);
}

function doomKeyCode(keyCode) {
    switch (keyCode) {
        case 8: return 127; // KEY_BACKSPACE
        case 17: return (0x80 + 0x1d); // KEY_RCTRL
        case 90: // Z
        case 75: // K
        case 16: // Shift
            return (0x80 + 0x1d); // Fire (Ctrl)
        case 10: return 13; // Enter
        case 13: return 13; // Enter
        case 18: return (0x80 + 0x38); // KEY_RALT
        case 88: // X
        case 74: return (0x80 + 0x38); // J -> Strafe (Alt)
        case 32: // Space
        case 76: return 32; // L -> Open (Space)
        case 37: return 0xac; // Left Arrow -> Turn Left
        case 39: return 0xae; // Right Arrow -> Turn Right
        case 38: // Up Arrow
        case 87: return 0xad; // W -> Forward
        case 40: // Down Arrow
        case 83: return 0xaf; // S -> Backward
        case 65: return 44;   // A -> ASCII ',' (Strafe Left)
        case 68: return 46;   // D -> ASCII '.' (Strafe Right)
        default:
            if (keyCode >= 65 && keyCode <= 90) return keyCode + 32; // lower case
            if (keyCode >= 112 && keyCode <= 123) return keyCode + 75; // KEY_F1
            return keyCode;
    }
}

return { DoomPlayer };
