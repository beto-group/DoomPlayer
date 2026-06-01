const path = require('path');
const fs = require('fs');

/**
 * Manages Doom WASM assets and WAD files
 */
class AssetManager {
    constructor(folderPath) {
        this.folderPath = folderPath;
        this.vaultPath = dc.app.vault.adapter.basePath;
        this.assetsDir = path.join(this.vaultPath, this.folderPath, 'data');

        // Assets to download (Updated to reliable source with embedded WAD)
        this.assets = [
            {
                name: 'doom.wasm',
                url: 'https://raw.githubusercontent.com/diekmann/wasm-fizzbuzz/gh-pages/doom/doom.wasm',
                description: 'Doom WebAssembly binary (Shareware WAD embedded)'
            }
        ];
    }

    async checkAssets() {
        try {
            if (!fs.existsSync(this.assetsDir)) return false;

            for (const asset of this.assets) {
                const assetPath = path.join(this.assetsDir, asset.name);
                if (!fs.existsSync(assetPath)) return false;
            }

            return true;
        } catch (e) {
            console.error('[Doom AssetManager] Error checking assets:', e);
            return false;
        }
    }

    async downloadAssets(onProgress) {
        if (!fs.existsSync(this.assetsDir)) {
            fs.mkdirSync(this.assetsDir, { recursive: true });
        }

        let completed = 0;
        for (const asset of this.assets) {
            const assetPath = path.join(this.assetsDir, asset.name);

            onProgress({
                message: `Downloading ${asset.name}...`,
                progress: (completed / this.assets.length) * 100
            });

            try {
                const response = await fetch(asset.url);
                if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

                const buffer = await response.arrayBuffer();
                fs.writeFileSync(assetPath, Buffer.from(buffer));

                completed++;
            } catch (e) {
                console.error(`[Doom AssetManager] Failed to download ${asset.name}:`, e);
                throw e;
            }
        }

        onProgress({ message: 'Installation complete!', progress: 100 });
    }

    getAssetUrl(name) {
        // Return a local URL that the browser can load
        // Datacore/Obsidian usually handles this via dc.app.vault.adapter.getResourcePath
        const assetPath = path.join(this.folderPath, 'data', name);
        return dc.app.vault.adapter.getResourcePath(assetPath);
    }

    getAssetsDir() {
        return this.assetsDir;
    }
}

return { AssetManager };
