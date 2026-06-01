/**
 * Installer component for downloading Doom assets
 */
function Installer({ assetManager, onComplete, styles }) {
    const { useState } = dc;
    const [installing, setInstalling] = useState(false);
    const [progress, setProgress] = useState(0);
    const [message, setMessage] = useState('');
    const [error, setError] = useState(null);

    async function startInstall() {
        setInstalling(true);
        setError(null);
        try {
            await assetManager.downloadAssets(function(update) {
                setMessage(update.message);
                setProgress(update.progress);
            });
            // Small delay for UX
            setTimeout(onComplete, 1000);
        } catch (e) {
            setError(e.message);
            setInstalling(false);
        }
    }

    return (
        <div style={styles.container}>
            <div style={styles.card}>
                <h2 style={styles.title}>Doom Installation</h2>
                <p style={styles.text}>
                    To play Doom, we need to download the official shareware assets and the WebAssembly engine (~3MB).
                    These will be stored locally in your vault.
                </p>

                {!installing ? (
                    <button style={styles.button} onClick={startInstall}>
                        Install Doom Assets
                    </button>
                ) : (
                    <div>
                        <div style={{ ...styles.text, textAlign: 'left', marginBottom: '8px', fontSize: '12px', fontFamily: 'monospace' }}>
                            {message}
                        </div>
                        <div style={styles.progressContainer}>
                            <div style={{ ...styles.progressBar, width: `${progress}%` }}></div>
                        </div>
                    </div>
                )}

                {error && <div style={styles.errorText}>Error: {error}</div>}
            </div>
        </div>
    );
}

return { Installer };
