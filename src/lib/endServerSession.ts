import { API_BASE_URL, ENDPOINTS } from './api';
import { fetchTextWithTimeout } from './fetchWithTimeout';

const TIMEOUT_MS = 8_000;

export interface EndedSession {
    accessToken: string | null;
    refreshToken: string | null;
    /** The push token this phone last registered for the account. */
    pushToken: string | null;
}

let ending: Promise<void> = Promise.resolve();

/** Settles when the last sign-out has reached the server or given up; registering a push token waits for it. */
export const serverSessionEnded = () => ending;

/**
 * Tells the server that the player signed out on this phone: no more notifications for the account
 * here, and its refresh token is gone. The phone itself is already signed out, so this never rejects
 * and nothing has to wait for it.
 */
export function endServerSession({ accessToken, refreshToken, pushToken }: EndedSession): Promise<void> {
    if (!accessToken || !refreshToken) return ending;
    let access = accessToken;
    let refresh = refreshToken;

    // Not through apiClient: its session is over, and it would store what a refresh returns.
    const post = (url: string, body: unknown, authorized = true) => fetchTextWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authorized ? { Authorization: `Bearer ${access}` } : {}) },
        body: JSON.stringify(body),
    }, TIMEOUT_MS);

    // After a longer pause the access token has expired, and both requests need a valid one.
    const send = async (url: string, body: () => unknown) => {
        const response = await post(url, body());
        if (response.status !== 401) return;
        const renewed = await post(`${API_BASE_URL}/api/Auth/refreshtoken`, { AccessToken: access, RefreshToken: refresh }, false);
        if (!renewed.ok) return;
        const data = JSON.parse(await renewed.text());
        access = data.accessToken?.token ?? data.accessToken;
        refresh = data.refreshToken;
        await post(url, body());
    };

    ending = (async () => {
        try {
            if (pushToken) await send(ENDPOINTS.RELEASE_PUSH_TOKEN, () => ({ token: pushToken }));
        } catch (error) {
            console.warn('[Auth] Push token release failed:', error);
        }
        try {
            await send(`${API_BASE_URL}/api/Auth/logout`, () => refresh);
        } catch (error) {
            console.warn('[Auth] Logout API error:', error);
        }
    })();
    return ending;
}
