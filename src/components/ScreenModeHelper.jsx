/**
 * ScreenModeHelper component for handling Full Tab and Fullscreen modes
 */
function ScreenModeHelper({ containerRef, styles, onModeChange, onOpenDebug, onOpenLeaderboard }) {
    const { useState, useEffect, useRef, useCallback } = dc;
    const [activeMode, setActiveMode] = useState('fullTab'); // Start in fullTab as requested
    const [isFullscreen, setIsFullscreen] = useState(false);
    const stateRefs = useRef({
        placeholder: null,
        parentPositionInfo: null,
    }).current;

    // DOM Helpers
    function findNearestAncestorWithClass(element, className) {
        if (!element) return null;
        let current = element.parentNode;
        while (current) {
            if (current.classList && current.classList.contains(className)) return current;
            current = current.parentNode;
        }
        return null;
    }

    function findDirectChildByClass(parent, className) {
        if (!parent) return null;
        for (const child of parent.children) {
            if (child.classList && child.classList.contains(className)) return child;
        }
        return null;
    }

    const applyFullTab = useCallback(function(container) {
        const targetPaneContent = findNearestAncestorWithClass(container, "workspace-leaf-content");
        if (!targetPaneContent) return false;

        const contentWrapper = findDirectChildByClass(targetPaneContent, "view-content") || targetPaneContent;

        // Save original state
        stateRefs.placeholder = document.createElement("div");
        stateRefs.placeholder.style.display = "none";
        container.parentNode.insertBefore(stateRefs.placeholder, container);

        stateRefs.parentPositionInfo = {
            element: contentWrapper,
            original: window.getComputedStyle(contentWrapper).position,
        };

        if (stateRefs.parentPositionInfo.original === "static") {
            contentWrapper.style.position = "relative";
        }

        contentWrapper.appendChild(container);
        Object.assign(container.style, {
            position: "absolute",
            top: "0",
            left: "0",
            width: "100%",
            height: "100%",
            zIndex: "9998",
            overflow: "hidden",
            backgroundColor: 'var(--background-primary)'
        });
        return true;
    }, []);

    const resetFullTab = useCallback(function(container) {
        if (stateRefs.placeholder?.parentNode) {
            stateRefs.placeholder.parentNode.replaceChild(container, stateRefs.placeholder);
        }
        if (stateRefs.parentPositionInfo?.element) {
            stateRefs.parentPositionInfo.element.style.position =
                stateRefs.parentPositionInfo.original === "static" ? "" : stateRefs.parentPositionInfo.original;
        }
        container.removeAttribute("style");
        stateRefs.placeholder = null;
        stateRefs.parentPositionInfo = null;
    }, []);

    const applyFullscreen = useCallback(function(container) {
        if (container.requestFullscreen) container.requestFullscreen();
        else if (container.webkitRequestFullscreen) container.webkitRequestFullscreen();
        else if (container.msRequestFullscreen) container.msRequestFullscreen();
    }, []);

    useEffect(function() {
        function handleFsChange() {
            setIsFullscreen(!!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement));
        }
        document.addEventListener('fullscreenchange', handleFsChange);
        document.addEventListener('webkitfullscreenchange', handleFsChange);
        document.addEventListener('msfullscreenchange', handleFsChange);
        return function() {
            document.removeEventListener('fullscreenchange', handleFsChange);
            document.removeEventListener('webkitfullscreenchange', handleFsChange);
            document.removeEventListener('msfullscreenchange', handleFsChange);
        };
    }, []);

    useEffect(function() {
        const container = containerRef.current;
        if (!container) return;

        if (activeMode === 'fullTab') {
            applyFullTab(container);
        } else {
            resetFullTab(container);
        }

        if (onModeChange) onModeChange(activeMode);

        return function() {
            if (activeMode === 'fullTab') resetFullTab(container);
        };
    }, [activeMode, containerRef, applyFullTab, resetFullTab, onModeChange]);

    function toggleFullscreen(e) {
        e.stopPropagation();
        const container = containerRef.current;
        if (!container) return;

        if (isFullscreen) {
            if (document.exitFullscreen) document.exitFullscreen();
            else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
            else if (document.msExitFullscreen) document.msExitFullscreen();
        } else {
            applyFullscreen(container);
        }
    }

    function toggleFullTab(e) {
        e.stopPropagation();
        setActiveMode(function(prev) { return prev === 'fullTab' ? 'default' : 'fullTab'; });
    }

    return (
        <div style={styles.controlsContainer}>
            {/* Leaderboard Button */}
            <button
                className="mode-button"
                style={styles.modeButton}
                onClick={function(e) {
                    e.stopPropagation();
                    if (containerRef.current) containerRef.current.focus();
                    if (onOpenLeaderboard) onOpenLeaderboard();
                }}
                title="View Achievements / Leaderboard"
            >
                <dc.Icon icon="trophy" style={styles.modeIcon} />
                <span style={styles.modeLabel}>RANK</span>
            </button>

            {/* Debug Button */}
            <button
                className="mode-button"
                style={styles.modeButton}
                onClick={function(e) {
                    e.stopPropagation();
                    if (containerRef.current) containerRef.current.focus();
                    if (onOpenDebug) onOpenDebug();
                }}
                title="Toggle Diagnostics / Open External"
            >
                <dc.Icon icon="terminal" style={styles.modeIcon} />
                <span style={styles.modeLabel}>DEBUG</span>
            </button>

            {/* FullTab Button */}
            <button
                className="mode-button"
                style={{
                    ...styles.modeButton,
                    ...(activeMode === 'fullTab' ? styles.modeButtonActive : {})
                }}
                onClick={function(e) {
                    if (containerRef.current) containerRef.current.focus();
                    toggleFullTab(e);
                }}
                title="Toggle Full Tab (Fill Pane)"
            >
                <dc.Icon icon="maximize-2" style={styles.modeIcon} />
                <span style={styles.modeLabel}>TAB</span>
            </button>

            {/* Fullscreen Button */}
            <button
                className="mode-button"
                style={{
                    ...styles.modeButton,
                    ...(isFullscreen ? styles.modeButtonActive : {})
                }}
                onClick={function(e) {
                    if (containerRef.current) containerRef.current.focus();
                    toggleFullscreen(e);
                }}
                title="Toggle System Fullscreen"
            >
                <dc.Icon icon="maximize" style={styles.modeIcon} />
                <span style={styles.modeLabel}>FULL</span>
            </button>
        </div>
    );
}

return { ScreenModeHelper };
