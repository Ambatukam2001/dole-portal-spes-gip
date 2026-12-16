import { createExternalAccountLinks, requestSystemSsoLaunch } from '@/backend/api/external-links.api.js';
import { showUnassignedSystemModal } from '@/scripts/modules/modals.js';

/* START EXTERNAL SYSTEMS OOP CONTROLLER */
export class ExternalsController {
    constructor() {
        this.initialized = false;
    }

    init() {
        if (this.initialized) return;
        this.initialized = true;
        window.addEventListener('portal:assign-user-confirmed', (event) => this.assignSelectedSystems(event.detail));
        window.addEventListener('portal:system-launch', (event) => this.launchSystem(event.detail));
    }

    /* Child function: persist only the selected Portal-to-system mappings. */
    async assignSystems(user, matches = []) {
        if (!user || !matches.length) return;
        const result = await createExternalAccountLinks(user, matches);
        if (result.error) {
            window.DEBUG?.error('EXTERNALS', 'External account assignment failed.', result.error);
            this.showNotice(result.error, 'danger');
            return;
        }
        window.DEBUG?.success('EXTERNALS', 'External account links saved.', { count: matches.length });
        this.showNotice(`${matches.length} system account${matches.length === 1 ? '' : 's'} assigned successfully.`, 'success');
    }

    /* Parent event handler delegates assignment to the child function above. */
    async assignSelectedSystems({ user, matches = [] } = {}) {
        return this.assignSystems(user, matches);
    }

    /* Child function: ask the trusted backend to generate the one-time SSO code.
       The browser never creates, stores, or signs this authorization token. */
    async generateAuthToken(systemKey) {
        return requestSystemSsoLaunch(systemKey);
    }

    /** Opens a controllable placeholder tab and renders a brief launch state while SSO resolves. */
    openPendingTab(label = 'system') {
        const tab = window.open('', '_blank');
        if (!tab) return null;
        try {
            const safeLabel = String(label).replace(/[<>&"]/g, '');
            tab.document.open();
            tab.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Launching ${safeLabel}...</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#1e293b}@media(prefers-color-scheme:dark){body{background:#0f172a;color:#e2e8f0}}</style></head><body><p>Opening ${safeLabel}...</p></body></html>`);
            tab.document.close();
        } catch {}
        return tab;
    }

    /** Navigates the pre-opened tab cleanly without retaining window.opener, or closes it on failure. */
    navigateTarget(destinationUrl, newTab, openInNewTab) {
        if (!destinationUrl) {
            if (newTab && !newTab.closed) {
                try { newTab.close(); } catch {}
            }
            return;
        }
        if (openInNewTab && newTab && !newTab.closed) {
            try { newTab.opener = null; } catch {}
            newTab.location.replace(destinationUrl);
            return;
        }
        window.location.href = destinationUrl;
    }

    async launchSystem({ systemKey, url, system, openInNewTab = false } = {}) {
        if (!systemKey) return;
        const done = (detail = {}) => window.dispatchEvent(new CustomEvent('portal:system-launch-done', { detail: { systemKey, ...detail } }));

        const newTab = openInNewTab ? this.openPendingTab(system?.title || systemKey) : null;

        const result = await this.generateAuthToken(systemKey);
        if (!result.error && result.data?.redirect_url) {
            this.navigateTarget(result.data.redirect_url, newTab, openInNewTab);
            done({ ok: true, redirected: true });
            return;
        }

        // START UNASSIGNED SYSTEM ACCESS VALIDATION
        if (/not assigned to this system/i.test(String(result.error || ''))) {
            this.navigateTarget(null, newTab, openInNewTab);
            const opened = showUnassignedSystemModal({ systemName: system?.title || systemKey, url, openInNewTab });
            if (!opened) this.showNotice(`${systemKey} is not assigned and has no configured system link. Contact an administrator.`, 'danger');
            done({ ok: false, reason: 'unassigned' });
            return;
        }
        // END UNASSIGNED SYSTEM ACCESS VALIDATION
        window.DEBUG?.warn('EXTERNALS', 'SSO launch is not available; opening the normal system link.', result.error || 'Missing redirect URL.');
        if (result.error && !/not authorized|session/i.test(String(result.error))) {
            this.showNotice(result.error, 'danger');
        }

        this.navigateTarget(url, newTab, openInNewTab);
        done({ ok: Boolean(url), fallback: Boolean(url) });
    }

    showNotice(message, type = 'info') {
        const notice = document.createElement('div');
        notice.className = `fixed bottom-5 right-5 z-[100] max-w-sm border px-4 py-3 text-sm font-semibold shadow-lg ${type === 'danger' ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300' : 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'}`;
        notice.textContent = message;
        document.body.appendChild(notice);
        window.setTimeout(() => notice.remove(), 4500);
    }
}

export const externalsController = new ExternalsController();
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => externalsController.init(), { once: true });
} else {
    externalsController.init();
}
/* END EXTERNAL SYSTEMS OOP CONTROLLER */