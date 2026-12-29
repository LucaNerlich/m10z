import {type Participant, type Assignment} from '@/app/apps/wichteln/types';

function escapeMarkdown(value: string): string {
    return value
        .replace(/\r?\n/g, ' ')
        .replace(/[\\`*_{}[\]()#+\-!]/g, '\\$&');
}

function formatReceiver(receiver: Participant): string {
    const profileInfo = receiver.profileUrl
        ? ` (Profil: ${escapeMarkdown(receiver.profileUrl)})`
        : '';
    return `**${escapeMarkdown(receiver.name)}**${profileInfo}`;
}

export function generateMarkdown(
    participants: Participant[],
    assignments: Assignment[]
): string {
    const participantMap = new Map(participants.map((p) => [p.id, p]));

    const createdAt = new Date().toLocaleDateString('de-DE', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
    const lines = ['# Wichteln Ergebnisse', '', `Erstellt am: ${createdAt}`, '', '## Zuordnungen', ''];

    for (const assignment of assignments) {
        const giver = participantMap.get(assignment.giverId);
        const receiver = participantMap.get(assignment.receiverId);
        if (giver && receiver) {
            lines.push(`- **${escapeMarkdown(giver.name)}** → ${formatReceiver(receiver)}`);
        }
    }

    lines.push('');
    return lines.join('\n');
}

// One owner for the Blob/anchor/revoke dance shared by both downloads; callers
// keep their own content generation and filename derivation.
function downloadMarkdownFile(markdown: string, prefix: string): void {
    const blob = new Blob([markdown], {type: 'text/markdown;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
}

export function downloadMarkdown(
    participants: Participant[],
    assignments: Assignment[]
): void {
    downloadMarkdownFile(generateMarkdown(participants, assignments), 'wichteln');
}

/**
 * Generate a Markdown document containing ONLY the given giver's own
 * assignment — safe to send to that participant without revealing the
 * complete pairing list.
 */
export function generateMarkdownForGiver(
    participants: Participant[],
    assignments: Assignment[],
    giverId: string
): string {
    const participantMap = new Map(participants.map((p) => [p.id, p]));
    const assignment = assignments.find((a) => a.giverId === giverId);
    const giver = participantMap.get(giverId);
    const receiver = assignment ? participantMap.get(assignment.receiverId) : undefined;
    if (!giver || !receiver) return '';

    return [
        '# Dein Wichtel-Geschenk',
        '',
        `Hallo ${escapeMarkdown(giver.name)},`,
        '',
        'Du beschenkst:',
        '',
        `- ${formatReceiver(receiver)}`,
        '',
        'Bitte niemandem verraten!',
        '',
    ].join('\n');
}

/**
 * Download a per-participant Markdown file containing only the giver's own
 * assignment.
 */
export function downloadMarkdownForGiver(
    participants: Participant[],
    assignments: Assignment[],
    giverId: string
): void {
    const markdown = generateMarkdownForGiver(participants, assignments, giverId);
    const giver = participants.find((p) => p.id === giverId);
    const safeName = (giver?.name ?? 'teilnehmer').replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '');
    downloadMarkdownFile(markdown, `wichteln-${safeName || 'teilnehmer'}`);
}
