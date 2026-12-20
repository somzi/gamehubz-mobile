export function getTournamentStatus(status?: number | null, opensAt?: string | null) {
    switch (Number(status)) {
        case 3: return 'live';
        case 4: return 'completed';
        case 5: return 'cancelled';
        case 0: return opensAt ? 'scheduled' : 'upcoming';
        default: return 'upcoming';
    }
}
