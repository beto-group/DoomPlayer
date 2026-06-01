const fs = require('fs');
const path = require('path');

/**
 * Manages player scores and records
 */
class ScoreTracker {
    constructor(folderPath) {
        this.folderPath = folderPath;
        this.vaultPath = dc.app.vault.adapter.basePath;
        this.recordsPath = `.datacore/doom/scores.json`;
    }

    async getScores() {
        try {
            const fullPath = path.join(this.folderPath, this.recordsPath);
            const exists = await dc.app.vault.adapter.exists(fullPath);
            if (!exists) return [];

            const content = await dc.app.vault.adapter.read(fullPath);
            return JSON.parse(content);
        } catch (e) {
            console.error('[ScoreTracker] Error reading scores:', e);
            return [];
        }
    }

    async saveScore(score) {
        try {
            const scores = await this.getScores();
            scores.push(Object.assign({}, score, {
                timestamp: new Date().toISOString()
            }));

            // Keep only top 100 or recent
            const sorted = scores.sort(function (a, b) { return b.kills - a.kills; }).slice(0, 100);

            const fullPath = path.join(this.folderPath, this.recordsPath);
            const dirPath = path.dirname(fullPath);

            // Ensure directory exists
            const dirExists = await dc.app.vault.adapter.exists(dirPath);
            if (!dirExists) {
                await dc.app.vault.adapter.mkdir(dirPath);
            }

            await dc.app.vault.adapter.write(fullPath, JSON.stringify(sorted, null, 2));
            return sorted;
        } catch (e) {
            console.error('[ScoreTracker] Error saving score:', e);
            throw e;
        }
    }

    formatIntermissionStats(stats) {
        return `Level Finished: E${stats.epsd + 1}M${stats.last + 1}\nKills: ${stats.kills}%\nItems: ${stats.items}%\nSecrets: ${stats.secret}%\nTime: ${stats.time}s`;
    }
}

return { ScoreTracker };
