import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useBadges } from '../context/BadgesContext';

/** How often an open match window re-reads its match. */
const REFRESH_INTERVAL_MS = 20_000;

/**
 * Keeps an open match window in step with the other side. The window reads its match once, when it
 * opens — so a result the opponent reported while it was already open never appeared in it: the
 * player sat on the entry form with nothing to confirm, and could file a report of their own on top.
 *
 * While `active`, `refresh` runs:
 *  - when the number of results waiting for this user changes — the server pushes it the moment the
 *    opponent reports, so the confirm buttons are there within a second;
 *  - when the app comes back to the foreground — the usual case: open the match, switch to the
 *    game, play, switch back to a window drawn before kick-off;
 *  - every 20 seconds, for what no push announces: the opponent confirming or rejecting this user's
 *    own report, an organizer entering the result, the other side of a ready check.
 *
 * `refresh` has to be quiet: no loader, and nothing the user is typing may be reset by it.
 */
export function useLiveMatchRefresh(active: boolean, refresh: () => void) {
    const { badges } = useBadges();
    // The callers' fetchers are rebuilt on every render; the timers must always reach the latest.
    const latest = useRef(refresh);
    latest.current = refresh;

    useEffect(() => {
        if (!active) return;

        const interval = setInterval(() => latest.current(), REFRESH_INTERVAL_MS);
        const appState = AppState.addEventListener('change', (next) => {
            if (next === 'active') latest.current();
        });

        return () => {
            clearInterval(interval);
            appState.remove();
        };
    }, [active]);

    // Only a change counts: the value the window opened with is what it has just loaded.
    const resultsToConfirm = badges.resultsToConfirm;
    const seen = useRef(resultsToConfirm);
    useEffect(() => {
        if (seen.current === resultsToConfirm) return;
        seen.current = resultsToConfirm;
        if (active) latest.current();
    }, [resultsToConfirm, active]);
}
