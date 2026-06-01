/**
 * Styles for the Doom Player component
 */
const STYLES = {
    container: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        background: '#000',
        color: '#fff',
        fontFamily: '"Inter", sans-serif',
        overflow: 'hidden',
        position: 'relative'
    },

    centeredContainer: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '20px',
        padding: '40px',
        textAlign: 'center'
    },

    card: {
        background: '#18181b', // zinc-900
        border: '1px solid #27272a', // zinc-800
        borderRadius: '12px',
        padding: '32px',
        maxWidth: '450px',
        width: '100%',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
    },

    title: {
        fontSize: '24px',
        fontWeight: '700',
        marginBottom: '8px',
        textTransform: 'uppercase',
        letterSpacing: '0.05em'
    },

    text: {
        color: '#a1a1aa', // zinc-400
        fontSize: '14px',
        lineHeight: '1.6',
        marginBottom: '24px'
    },

    button: {
        padding: '12px 24px',
        background: '#fff',
        color: '#000',
        border: 'none',
        borderRadius: '6px',
        fontSize: '14px',
        fontWeight: '600',
        cursor: 'pointer',
        transition: 'all 0.2s ease',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px'
    },

    progressContainer: {
        width: '100%',
        height: '6px',
        background: '#27272a',
        borderRadius: '3px',
        overflow: 'hidden',
        marginTop: '16px'
    },

    progressBar: {
        height: '100%',
        background: '#fff',
        transition: 'width 0.3s ease'
    },

    canvas: {
        imageRendering: 'pixelated',
        width: '100%',
        height: '100%',
        objectFit: 'contain',
        display: 'block',
        margin: '0 auto',
        boxShadow: '0 0 100px rgba(160, 118, 249, 0.1)',
        cursor: 'crosshair',
        outline: 'none'
    },

    errorText: {
        color: '#ef4444',
        fontSize: '12px',
        marginTop: '12px'
    },

    loadingSpinner: {
        width: '40px',
        height: '40px',
        border: '3px solid rgba(255, 255, 255, 0.1)',
        borderTopColor: '#fff',
        borderRadius: '50%',
        animation: 'spin 1s linear infinite'
    },

    // Screen Mode Controls
    controlsContainer: {
        position: 'absolute',
        top: '12px',
        right: '12px',
        display: 'flex',
        gap: '8px',
        padding: '6px',
        borderRadius: '10px',
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
        zIndex: 1000,
        transition: 'all 0.3s ease'
    },
    modeButton: {
        width: '40px',
        height: '40px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        color: 'rgba(255, 255, 255, 0.6)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '8px',
        cursor: 'pointer',
        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
        outline: 'none',
    },
    modeButtonActive: {
        backgroundColor: 'rgba(160, 118, 249, 0.15)',
        color: '#a076f9',
        border: '1px solid rgba(160, 118, 249, 0.4)',
        boxShadow: '0 0 12px rgba(160, 118, 249, 0.2)',
    },
    modeIcon: {
        fontSize: '16px',
        lineHeight: '1'
    },
    modeLabel: {
        fontSize: '8px',
        marginTop: '2px',
        fontWeight: '700',
        letterSpacing: '0.5px'
    }
};

// Add keyframes for spinner
if (typeof document !== 'undefined') {
    const styleSheet = document.createElement("style");
    styleSheet.type = "text/css";
    styleSheet.innerText = `
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .mode-button:hover {
        background-color: rgba(255, 255, 255, 0.15) !important;
        color: #fff !important;
        border-color: rgba(255, 255, 255, 0.3) !important;
        transform: translateY(-1px);
    }
    .mode-button:active {
        transform: translateY(0px) scale(0.95);
    }
  `;
    document.head.appendChild(styleSheet);
}

return { STYLES };
