/**
 * View factory for Doom Player
 */
async function View({ folderPath }) {
  const { useState, useEffect, useCallback } = dc;

  try {
    console.log('[Doom Player] Initializing with folderPath:', folderPath);

    // Load dependencies using absolute path resolution
    const stylesPath = folderPath + '/src/styles/styles.jsx';
    const assetMgrPath = folderPath + '/src/utils/assetManager.jsx';
    const installerPath = folderPath + '/src/components/Installer.jsx';
    const doomPlayerPath = folderPath + '/src/components/DoomPlayer.jsx';
    const screenModePath = folderPath + '/src/components/ScreenModeHelper.jsx';
    const debugWinPath = folderPath + '/src/components/DoomDebug/DebugWindowManager.js';
    const scannerPath = folderPath + '/src/hooks/useDoomScanner.js';

    const { STYLES } = await dc.require(stylesPath);
    const { AssetManager } = await dc.require(assetMgrPath);
    const { Installer } = await dc.require(installerPath);
    const { DoomPlayer } = await dc.require(doomPlayerPath);
    const { ScreenModeHelper } = await dc.require(screenModePath);
    const { openDebugWindow } = await dc.require(debugWinPath);
    const { useDoomScanner } = await dc.require(scannerPath);

    function ViewComponent() {
      const [status, setStatus] = useState('checking'); // checking, missing, ready
      const [error, setError] = useState(null);
      const [assetManager] = useState(function() { return new AssetManager(folderPath); });

      const checkAssets = useCallback(async function() {
        try {
          setStatus('checking');
          const exists = await assetManager.checkAssets();
          setStatus(exists ? 'ready' : 'missing');
        } catch (e) {
          console.error('[Doom Player] Error checking assets:', e);
          setError(e.message);
        }
      }, [assetManager]);

      useEffect(function() {
        checkAssets();
      }, [checkAssets]);

      // Polling watch daemon linked to data/mcp_commands.json
      useEffect(function() {
        let active = true;
        async function pollCommands() {
          try {
            const commandPath = folderPath + '/data/mcp_commands.json';
            const content = await dc.ops.read(commandPath);
            if (!active) return;
            if (content) {
              const parsed = JSON.parse(content);
              if (parsed && parsed.action === 'reload' && !parsed.executed) {
                // Mark executed
                parsed.executed = true;
                parsed.timestamp = Date.now();
                await dc.ops.write(commandPath, JSON.stringify(parsed, null, 2));
                // Reload component
                window.location.reload();
              }
            }
          } catch (e) {
            // Silently ignore or log command polling errors
          }
          if (active) {
            setTimeout(pollCommands, 2000);
          }
        }
        pollCommands();
        return function() {
          active = false;
        };
      }, []);

      if (error) {
        return (
          <div style={STYLES ? STYLES.centeredContainer : { padding: '20px', color: 'red' }}>
            <h2>Initialization Error</h2>
            <p>{error}</p>
          </div>
        );
      }

      if (status === 'checking') {
        return (
          <div style={STYLES.centeredContainer}>
            <div style={STYLES.loadingSpinner}></div>
            <p style={STYLES.text}>Checking Doom assets...</p>
          </div>
        );
      }

      if (status === 'missing') {
        return (
          <Installer
            assetManager={assetManager}
            onComplete={checkAssets}
            styles={STYLES}
          />
        );
      }

      return (
        <DoomPlayer
          assetManager={assetManager}
          styles={STYLES}
          ScreenModeHelper={ScreenModeHelper}
          folderPath={folderPath}
          openDebugWindow={openDebugWindow}
          useDoomScanner={useDoomScanner}
        />
      );
    }

    return <ViewComponent />;
  } catch (e) {
    console.error('[Doom Player] Critical Factory Error:', e);
    return (
      <div style={{ padding: '20px', backgroundColor: '#200', color: '#f88', border: '1px solid red', borderRadius: '8px' }}>
        <h3>Critical Initialization Error</h3>
        <p>{e.message}</p>
        <pre style={{ fontSize: '10px', opacity: 0.7 }}>{e.stack}</pre>
      </div>
    );
  }
}

return { View };
