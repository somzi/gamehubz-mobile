// MatchStatus is independent of TournamentStatus. A live game (3) can still take a result.
export function matchView(
    status: number | null | undefined,
    fallback: 'pending_availability' | 'scheduled' | 'ready_phase' | 'completed',
) {
    switch (Number(status)) {
        case 4:
        case 5: return 'completed';
        case 3:
        case 6: return 'ready_phase';
        default: return fallback;
    }
}
