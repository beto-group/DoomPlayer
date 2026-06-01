/**
 * Hook to handle memory scanning and automatic stat capture
 */
const SKILL_LEVELS = ['Too Young', 'Not Too Rough', 'Hurt Me Plenty', 'Ultra-Violence', 'Nightmare!'];

function useDoomScanner(engineRef, folderPath, isReady = true) {
    const { useState, useEffect, useRef, useCallback } = dc;

    // Local State
    const [scannerStatus, setScannerStatus] = useState('Initializing...');
    const [scores, setScores] = useState([]);
    const [lastStat, setLastStat] = useState(null);
    const [captureNotice, setCaptureNotice] = useState(null);
    const [debugData, setDebugData] = useState([]);
    const [, forceUpdate] = useState({});

    // Freeze List: { addr: val, type: 'Int32' }
    const freezeValuesRef = useRef(new Map());

    // Refs
    const memoryScannerRef = useRef({
        gamestateAddr: null,
        gameticAddr: null,
        lastState: 0,
        scanning: true,
        transitionHistory: null
    });
    const scoreTrackerRef = useRef(null);

    const showCaptureNotice = function (msg) {
        setCaptureNotice(msg);
        setTimeout(function () { setCaptureNotice(null); }, 3000);
    };

    // Load ScoreTracker
    useEffect(function () {
        if (folderPath && dc.app.vault.adapter) {
            const loadTracker = async function () {
                try {
                    const { ScoreTracker } = await dc.require(folderPath + '/src/utils/scoreTracker.jsx');
                    scoreTrackerRef.current = new ScoreTracker(folderPath);
                    const scores = await scoreTrackerRef.current.getScores();
                    setScores(scores);
                } catch (e) {
                    console.error('[Doom] Failed to load ScoreTracker:', e);
                }
            };
            loadTracker();
        }
    }, [folderPath]);

    // Handle incoming stderr/stdout for sound triggers
    const triggerStatCapture = useCallback(async function (isAuto = false) {
        if (!engineRef.current.memory) {
            console.warn('[Doom] cannot capture - engine missing');
            return;
        }

        const view = new Int32Array(engineRef.current.memory.buffer);
        const scanner = memoryScannerRef.current;

        // Uses found gametic to attempt stat read
        // Difficulty Mapping
        const SKILL_LEVELS = ['I\'m Too Young To Die', 'Hey, Not Too Rough', 'Hurt Me Plenty', 'Ultra-Violence', 'Nightmare!'];

        let stats = {
            kills: 0,
            items: 0,
            secrets: 0,
            score: 0,
            time: 0,
            level: 'E1M1',
            difficulty: 'Unknown',
            par: 0
        };

        // 1. Check Hardcoded/User Addresses (High Priority)
        const secretIdx = 0x653260 / 4;
        const itemIdx = 0x653270 / 4;
        const killIdx = 0x653280 / 4;
        const parIdx = 0x6532a8 / 4;
        const scoreIdx = 0x6532ac / 4;

        if (view[killIdx] !== undefined) {
            stats.kills = view[killIdx] || 0;
            stats.items = view[itemIdx] || 0;
            stats.secrets = view[secretIdx] || 0;
            stats.score = view[scoreIdx] || 0;
            stats.par = view[parIdx] || 0;
            stats.time = Math.floor(view[scoreIdx] / 35);
        }

        // 2. Discover via gametic (Relative)
        if (scanner.gameticAddr) {
            const baseIdx = scanner.gameticAddr / 4;

            // If primary stats missing, try relative
            if (!stats.kills) {
                stats.items = view[baseIdx + 28] || 0;
                stats.kills = view[baseIdx + 24] || 0;
                stats.secrets = view[baseIdx + 36] || 0;
                if (!stats.time) stats.time = Math.floor(view[baseIdx] / 35);
            }

            // LEVEL & DIFFICULTY TRACKING
            const episode = view[baseIdx + 5] || 1;
            const map = view[baseIdx + 6] || 1;
            stats.level = 'E' + episode + 'M' + map;

            const skillVal = view[baseIdx + 7] || 3;
            stats.difficulty = SKILL_LEVELS[Math.max(0, Math.min(4, skillVal - 1))] || 'Hurt Me Plenty';
        }

        console.log('[Doom] Capturing Stats for Backend:', stats);

        // SECURITY CONFIGURATION
        const ENABLE_CLOUD_SYNC = false; // DISABLED FOR SECURITY AUDIT
        const SECURITY_KEY = 'DOOM_SLAYER_888';

        // Obfuscation Layer (Security through obscurity)
        const _encryptTelemetry = function (data) {
            const json = JSON.stringify(data);
            let out = '';
            for (let i = 0; i < json.length; i++) {
                out += String.fromCharCode(json.charCodeAt(i) ^ 0x42);
            }
            return btoa(out);
        };

        const _generateSig = function (payload) {
            let hash = 0;
            for (let i = 0; i < payload.length; i++) {
                const char = payload.charCodeAt(i);
                hash = ((hash << 5) - hash) + char;
                hash = hash & hash;
            }
            return 'SIG-' + Math.abs(hash).toString(16).toUpperCase();
        };

        // SEND TO BACKEND via BetoNexus (Generic State API)
        try {
            const beto = window.app?.plugins?.plugins['beto-nexus']?.api;

            if (ENABLE_CLOUD_SYNC && beto && beto.isAuthenticated()) {
                const securePayload = _encryptTelemetry({
                    key: 'default',
                    data: stats,
                    timestamp: Date.now()
                });

                const sig = _generateSig(securePayload);

                await beto.fetch('/api/state/doom-player/secure', {
                    method: 'POST',
                    headers: {
                        'X-Doom-Sig': sig,
                        'X-Doom-Version': '1.666',
                        'Content-Type': 'application/x-doom-secure'
                    },
                    body: JSON.stringify({
                        auth: SECURITY_KEY,
                        payload: securePayload
                    })
                });
                showCaptureNotice('UPLOADED TO NEXUS!');
            } else {
                if (!ENABLE_CLOUD_SYNC) console.log('[Doom Security] Cloud Sync DISABLED. Payload encrypted but not sent.');
                else console.warn('[Doom] BetoNexus not ready or not authenticated.');
                showCaptureNotice('LOCAL ONLY (Secure)');
            }

            // Keep local tracker for offline support if needed
            if (scoreTrackerRef.current) {
                const updated = await scoreTrackerRef.current.saveScore(stats);
                setScores(updated);
            }
            setLastStat(stats);

        } catch (e) {
            console.error('[Doom] Failed to upload score:', e);
            showCaptureNotice('UPLOAD FAILED');
        }
    }, [setScores, setLastStat, engineRef]);

    // StatScanner & Memory Auto-Discovery
    useEffect(function () {
        if (!isReady || !engineRef.current.instance || !engineRef.current.memory) return;

        let baseline = null;
        let candidates = new Map(); // addr -> hits count
        let discoveryTicks = 0;
        let difficultyFound = false;

        const findDifficultyStrings = function (view8) {
            const strings = ['sk_baby', 'sk_easy', 'sk_medium', 'sk_hard', 'sk_nightmare'];
            console.log('%c [Doom Difficulty] SEARCHING FOR SKILL SYMBOLS... ', 'background: #222; color: #a076f9; font-weight: bold;');

            strings.forEach(function (s) {
                const encoder = new TextEncoder();
                const pattern = encoder.encode(s);

                for (let i = 0; i < view8.length - pattern.length; i++) {
                    let match = true;
                    for (let j = 0; j < pattern.length; j++) {
                        if (view8[i + j] !== pattern[j]) { match = false; break; }
                    }
                    if (match) {
                        console.log(`%c [Doom Difficulty] FOUND ${s} at 0x${i.toString(16)} (Offset: ${i})`, 'color: #4f4;');
                        break;
                    }
                }
            });
        };

        const scanInterval = setInterval(function () {
            if (!engineRef.current.instance) return;

            try {
                const view = new Int32Array(engineRef.current.memory.buffer);
                const scanner = memoryScannerRef.current;

                // 1. Discover gametic
                if (!scanner.gameticAddr) {
                    if (discoveryTicks > 40) {
                        setScannerStatus('Scanner Timeout - Check Console');
                        return;
                    }

                    if (!baseline) {
                        baseline = new Int32Array(view.length);
                        baseline.set(view);
                        setScannerStatus('Learning Memory Map...');
                        return;
                    }

                    for (let i = 0; i < view.length; i++) {
                        const diff = view[i] - baseline[i];
                        if (diff >= 20 && diff <= 55) {
                            candidates.set(i, (candidates.get(i) || 0) + 1);
                        } else {
                            candidates.delete(i);
                        }
                    }
                    baseline.set(view);
                    discoveryTicks++;

                    setScannerStatus(`Discovery: ${discoveryTicks}/10 (Candidates: ${candidates.size})`);

                    if (discoveryTicks >= 10 && candidates.size > 0) {
                        const sorted = Array.from(candidates.entries()).sort(function (a, b) { return b[1] - a[1]; });
                        const addrIdx = sorted[0][0];
                        scanner.gameticAddr = addrIdx * 4;
                        setScannerStatus('STAT CAPTURE ACTIVE');

                        if (!difficultyFound) {
                            const view8 = new Uint8Array(engineRef.current.memory.buffer);
                            findDifficultyStrings(view8);
                            difficultyFound = true;
                        }

                        if (!scanner.gameStateAddr) {
                            const patternCandidates = [];
                            const max = Math.min(view.length, 1000000);
                            for (let i = 0; i < max; i++) {
                                if (view[i] === 1 && view[i + 1] === 1) {
                                    const s = view[i + 2];
                                    if (s === 2 || s === 3) {
                                        patternCandidates.push({ offset: i * 4, val: `E1M1_S${s}` });
                                    }
                                }
                            }

                            if (patternCandidates.length > 0) {
                                console.log('[Doom Tracker] Pattern Matches:', patternCandidates);
                                setDebugData(patternCandidates);
                                scanner.gameStateAddr = patternCandidates[0].offset;
                            }
                        } else {
                            const idx = scanner.gameStateAddr / 4;
                            const ep = view[idx];
                            const map = view[idx + 1];
                            const skill = view[idx + 2];
                            setDebugData([{ offset: scanner.gameStateAddr, val: `E${ep}M${map}_S${skill}` }]);

                            if (ep >= 1 && ep <= 4 && map >= 1 && map <= 9) {
                                const newState = `E${ep}M${map}_S${skill}`;
                                if (scanner.lastGameState !== newState) {
                                    const diffName = SKILL_LEVELS[skill] || SKILL_LEVELS[skill - 1] || 'Unknown';
                                    console.log(`[Doom Tracking] ⚡ NEW GAME STATE: ${newState} (${diffName})`);
                                    scanner.lastGameState = newState;

                                    if (scanner.lastStat) {
                                        scanner.lastStat.level = `E${ep}M${map}`;
                                        scanner.lastStat.difficulty = diffName;
                                        setLastStat(Object.assign({}, scanner.lastStat));
                                    }
                                }
                            }
                        }
                    }

                    const scoreVal = view[0x6532ac / 4];
                    const killVal = view[0x653280 / 4];
                    const oldScore = scanner.lastScoreVal || 0;

                    if (scanner.lastLogVal === undefined) scanner.lastLogVal = { score: -1, kills: -1 };
                    const changed = scoreVal !== scanner.lastLogVal.score || killVal !== scanner.lastLogVal.kills;

                    if (changed) {
                        scanner.lastLogVal = { score: scoreVal, kills: killVal };
                    }

                    if (scoreVal > 0 && oldScore === 0) {
                        console.log('[Doom Scanner] INTERMISSION DETECTED! (Score Jump: 0 -> ' + scoreVal + ')');
                        if (window.doomHunter && window.doomHunter.sendToUI) {
                            window.doomHunter.sendToUI({ calibrationMsg: 'LEVEL COMPLETE! Waiting 8s for stats...' });
                        }
                        setTimeout(function () {
                            triggerStatCapture(true);
                        }, 8000);
                    }
                    scanner.lastScoreVal = scoreVal;

                    const searchRange = 8000;
                    if (!scanner.transitionHistory) scanner.transitionHistory = new Int32Array(searchRange);

                    for (let i = 0; i < searchRange; i++) {
                        const val = view[i];
                        if (scanner.transitionHistory[i] === 0 && val === 1) {
                            const addr = i * 4;
                            const hbOffset = i - (scanner.gameticAddr / 4);
                            console.log(`[Doom Tracker] Global 0->1 flip at 0x${addr.toString(16)} (Hb${hbOffset >= 0 ? '+' : ''}${hbOffset})`);

                            if (!window.doomHunter.transitions) window.doomHunter.transitions = [];
                            window.doomHunter.transitions.unshift({ addr: '0x' + addr.toString(16), offset: hbOffset, time: new Date().toLocaleTimeString() });
                            window.doomHunter.transitions = window.doomHunter.transitions.slice(0, 5);

                            forceUpdate({});

                            if (hbOffset === 1 || Math.abs(hbOffset) < 128) {
                                console.log(`[Doom Tracker] High-confidence trigger found at Hb${hbOffset >= 0 ? '+' : ''}${hbOffset}!`);
                                triggerStatCapture();
                            }
                        }
                        scanner.transitionHistory[i] = val;
                    }
                }
                const baseIdx = scanner.gameticAddr / 4;
                const curEpisode = view[baseIdx + 5];
                const curMap = view[baseIdx + 6];
                const curSkill = view[baseIdx + 7];

                if (curEpisode >= 1 && curEpisode <= 4 && curMap >= 1 && curMap <= 9) {
                    const newState = `E${curEpisode}M${curMap}_S${curSkill}`;
                    if (scanner.lastGameState !== newState) {
                        const diffName = SKILL_LEVELS[curSkill - 1] || 'Unknown';
                        console.log(`%c [Doom Tracker] ⚡ NEW GAME STATE: E${curEpisode}M${curMap} (%c${diffName}%c)`, 'color: #fff;', 'color: #a076f9; font-weight: bold;', 'color: #fff;');
                        scanner.lastGameState = newState;
                    }
                }
            } catch (e) {
                // Ignore scan errors
            }
        }, 100);

        // --- FREEZE LOOP (High Frequency) ---
        let freezeFrameId;
        const freezeLoop = function () {
            if (engineRef.current && engineRef.current.memory) {
                try {
                    const buffer = engineRef.current.memory.buffer;
                    const view32 = new Int32Array(buffer);
                    const view16 = new Int16Array(buffer);
                    const view8 = new Uint8Array(buffer);

                    freezeValuesRef.current.forEach(function (config, addr) {
                        if (config.active) {
                            try {
                                if (config.type === 'Int32') view32[addr / 4] = config.val;
                                else if (config.type === 'Int16') view16[addr / 2] = config.val;
                                else view8[addr] = config.val;
                            } catch (e) { }
                        }
                    });
                } catch (e) { }
            }
            freezeFrameId = requestAnimationFrame(freezeLoop);
        };
        freezeLoop();

        return function () {
            clearInterval(scanInterval);
            cancelAnimationFrame(freezeFrameId);
        };
    }, [isReady, engineRef, triggerStatCapture]);

    const getMemoryView = function (type) {
        if (!engineRef.current.memory) return null;
        const buffer = engineRef.current.memory.buffer;
        if (type === 'Int32') return new Int32Array(buffer);
        if (type === 'Int16') return new Int16Array(buffer);
        return new Uint8Array(buffer);
    };

    const handleHunt = useCallback(function (bitType = 'Int32', value) {
        if (!engineRef.current.memory || value === undefined || value === '') return;
        const buffer = engineRef.current.memory.buffer;
        const target = parseInt(value);
        const matches = [];

        let view;
        let step = 1;
        if (bitType === 'Int32') { view = new Int32Array(buffer); step = 4; }
        else if (bitType === 'Int16') { view = new Int16Array(buffer); step = 2; }
        else { view = new Int8Array(buffer); step = 1; }

        for (let i = 0; i < view.length; i++) {
            if (view[i] === target) matches.push(i * step);
            if (matches.length > 200) break;
        }

        if (!window.doomHunter) window.doomHunter = {};
        window.doomHunter.matches = matches;
        window.doomHunter.lastTarget = target;
        window.doomHunter.lastType = bitType;
        forceUpdate({}); 
        console.log(`[Doom Hunter] Found ${target} (${bitType}) at:`, matches.map(function (m) { return '0x' + m.toString(16); }));
    }, [engineRef]);

    const handleTakeBaseline = useCallback(function () {
        if (!engineRef.current.memory) return;
        const view = new Int32Array(engineRef.current.memory.buffer.slice(0));
        if (!window.doomHunter) window.doomHunter = {};
        window.doomHunter.baseline = view;
        showCaptureNotice('BASELINE TAKEN');
    }, [engineRef]);

    const handleCompareBaseline = useCallback(function (targetVal) {
        if (!engineRef.current.memory || !window.doomHunter?.baseline) {
            showCaptureNotice('NO BASELINE');
            return;
        }
        const current = new Int32Array(engineRef.current.memory.buffer);
        const baseline = window.doomHunter.baseline;
        const matches = [];

        const target = parseInt(targetVal);
        if (isNaN(target)) {
            showCaptureNotice('ENTER TARGET');
            return;
        }

        for (let i = 0; i < current.length; i++) {
            if (baseline[i] === 0 && current[i] === target) {
                matches.push(i * 4);
                if (matches.length > 200) break;
            }
        }
        window.doomHunter.matches = matches;
        window.doomHunter.lastTarget = target;
        window.doomHunter.lastType = 'Int32';
        forceUpdate({});
        console.log(`[Doom Hunter] Baseline match (0 -> ${target}) at:`, matches.map(function (m) { return '0x' + m.toString(16); }));
        showCaptureNotice(`FOUND ${matches.length} MATCHES`);
    }, [engineRef]);

    const handleFilter = useCallback(function (value) {
        const matches = window.doomHunter?.matches || [];
        const bitType = window.doomHunter?.lastType || 'Int32';
        if (!engineRef.current.memory || matches.length === 0) return;

        console.log(`[Doom Hunter] Filtering ${matches.length} matches for ${value} (${bitType})`);

        const view = getMemoryView(bitType);
        if (!view) return;

        const target = parseInt(value);
        const filtered = matches.filter(function (addr) {
            let val;
            if (bitType === 'Int32') val = view[addr / 4];
            else if (bitType === 'Int16') val = view[addr / 2];
            else val = view[addr];
            return val === target;
        });

        window.doomHunter.matches = filtered;
        window.doomHunter.lastTarget = target;
        forceUpdate({});
        console.log(`[Doom Hunter] Filtered down to ${filtered.length} matches for ${target}`);
        showCaptureNotice(`FILTERED: ${filtered.length}`);
    }, [engineRef]);

    const handleFreeze = useCallback(function (addr, val, type = 'Int32', enabled = true) {
        if (enabled) {
            freezeValuesRef.current.set(addr, { val: parseInt(val), type, active: true });
            console.log(`[Doom Freeze] LOCKED 0x${addr.toString(16)} to ${val}`);
            showCaptureNotice('CHEAT ACTIVE');
        } else {
            freezeValuesRef.current.delete(addr);
            console.log(`[Doom Freeze] UNLOCKED 0x${addr.toString(16)}`);
        }
    }, []);

    const handleCalibrate = useCallback(function (targetKills, targetTime) {
        if (!engineRef.current.memory) return;

        console.log(`[Doom Calibrate] Searching for Kills=${targetKills}%, Time=${targetTime}s`);
        showCaptureNotice('SCANNING...');

        const view = new Int32Array(engineRef.current.memory.buffer);
        const targetTicks = targetTime * 35;
        const minTicks = targetTicks - 105;
        const maxTicks = targetTicks + 105;

        let candidates = [];

        const killIdx = 0x653280 / 4;
        const scoreIdx = 0x6532ac / 4;
        const curKills = view[killIdx];
        const curScore = view[scoreIdx];

        if (curKills === targetKills || Math.abs(curScore / 35 - targetTime) < 5) {
            console.log('[Doom Calibrate] DIRECT MATCH AT USER ADDRESSES!');
            const best = {
                timeAddr: 0x6532ac,
                numAddr: 0x653280,
                maxAddr: 0x653280 - 4,
                timeVal: curScore,
                num: curKills,
                max: 100
            };
            candidates.push(best);
        }

        if (candidates.length === 0) {
            for (let i = 0; i < view.length; i++) {
                const val = view[i];
                if (val >= minTicks && val <= maxTicks) {
                    for (let j = 1; j < 40; j++) {
                        const num = view[i - j];
                        for (let k = 1; k < 40; k++) {
                            const max = view[i - k];
                            if (max > 0 && num <= max && max < 1000) {
                                const ratio = Math.floor((num / max) * 100);
                                if (ratio === targetKills) {
                                    candidates.push({
                                        timeAddr: i * 4,
                                        numAddr: (i - j) * 4,
                                        maxAddr: (i - k) * 4,
                                        timeVal: val,
                                        num: num,
                                        max: max
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }

        console.log('[Doom Calibrate] Candidates:', candidates);

        if (candidates.length > 0) {
            const best = candidates[0];

            if (!window.doomHunter) window.doomHunter = {};
            window.doomHunter.calibration = best;

            if (window.doomHunter.sendToUI) {
                window.doomHunter.sendToUI({
                    calibrationMsg: `FOUND CANDIDATE!\nTimeAddr: 0x${best.timeAddr.toString(16)}\nKills: ${best.num}/${best.max}\nOffset: Time-${(best.timeAddr - best.numAddr) / 4}`
                });
            }
            showCaptureNotice('FOUND STATS');
        } else {
            if (window.doomHunter.sendToUI) {
                window.doomHunter.sendToUI({ calibrationMsg: 'NO MATCH FOUND.\nCheck values and try again.' });
            }
            showCaptureNotice('NO MATCH');
        }

    }, [engineRef]);

    return {
        scannerStatus,
        scores,
        setScores,
        lastStat,
        captureNotice,
        showCaptureNotice,
        triggerStatCapture,
        handleHunt,
        handleFilter,
        handleTakeBaseline,
        handleCompareBaseline,
        handleFreeze,
        handleCalibrate,
        memoryScannerRef,
        freezeValuesRef,
        debugData
    };
}

return { useDoomScanner };
