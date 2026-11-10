import { authenticatedFetch, ENDPOINTS, getErrorMessage } from './api';
import { FriendRelationStatus, type FriendRelationStatusInfo } from '../types/social';

/** Unknown or incomplete relationship data must never turn into an "Add Friend" action. */
export function parseFriendRelation(data: any, otherUserId: string): FriendRelationStatusInfo {
    const rawStatus = data?.status ?? data?.Status;
    const status = typeof rawStatus === 'number' || (typeof rawStatus === 'string' && /^[0-6]$/.test(rawStatus))
        ? Number(rawStatus) : NaN;
    const id = data?.otherUserId ?? data?.OtherUserId;
    const requestId = data?.requestId ?? data?.RequestId ?? null;
    const pending = status === FriendRelationStatus.IncomingRequest || status === FriendRelationStatus.OutgoingRequest;
    if (typeof id !== 'string' || id.toLowerCase() !== otherUserId.toLowerCase()
        || !Number.isInteger(status) || status < FriendRelationStatus.None || status > FriendRelationStatus.Self
        || (pending && (typeof requestId !== 'string' || !requestId))) {
        throw new Error('Invalid friend relationship');
    }
    return { otherUserId: id, status, requestId };
}

export async function fetchFriendRelation(otherUserId: string): Promise<FriendRelationStatusInfo> {
    const response = await authenticatedFetch(ENDPOINTS.GET_FRIEND_STATUS(otherUserId));
    if (!response.ok) throw new Error(getErrorMessage(await response.text().catch(() => '')));
    return parseFriendRelation(await response.json(), otherUserId);
}
