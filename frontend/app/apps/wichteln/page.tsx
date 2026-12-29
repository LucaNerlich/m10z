'use client';

import {useEffect, useState} from 'react';

import {useHydrated} from '@/src/hooks/useStoredPreference';
import {Button} from '@/src/components/Button/Button';
import {Input} from '@/src/components/Input/Input';
import {EmptyState} from '@/src/components/EmptyState';
import {getItem, setItem, removeItem} from '@/src/lib/storage/localStorage';
import {shuffleAndAssign} from '@/src/lib/wichteln/shuffle';
import {parseWichtelnStorage} from '@/src/lib/wichteln/storage';
import {downloadMarkdown, downloadMarkdownForGiver} from '@/src/lib/wichteln/export';
import {validateName, validateProfileUrl, validateUniqueName, findDuplicateNames} from '@/src/lib/wichteln/validation';
import {type Participant, type Assignment} from './types';

import styles from './page.module.css';

const STORAGE_KEY = 'm10z-wichteln-state';

/** The banner text for hydrated duplicate names, or null when every name is unique. */
function duplicateNameError(names: string[]): string | null {
    const duplicates = findDuplicateNames(names);
    if (duplicates.length === 0) return null;
    return `Mehrere Teilnehmer heißen "${duplicates.join('", "')}". Bitte vor dem Zuordnen eindeutige Namen vergeben.`;
}

type FormErrors = {
    name?: string | null;
    profileUrl?: string | null;
};

export default function WichtelnPage() {
    const hydrated = useHydrated();
    const [participants, setParticipants] = useState<Participant[]>([]);
    const [assignments, setAssignments] = useState<Assignment[]>([]);
    const [newName, setNewName] = useState('');
    const [newProfileUrl, setNewProfileUrl] = useState('');
    const [editingId, setEditingId] = useState<string | null>(null);
    const [formErrors, setFormErrors] = useState<FormErrors>({});
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!hydrated) return;
        const readStoredState = () => {
            try {
                const raw = getItem<unknown>(STORAGE_KEY);
                const parsed = parseWichtelnStorage(raw);
                if (parsed) {
                    // Legacy payloads lack participant ids; persist the generated
                    // UUIDs once so later readLatest() lookups match hydrated ids.
                    const rawParticipants = (raw as {participants?: Array<{id?: unknown}>} | null)?.participants;
                    const needsIds =
                        Array.isArray(rawParticipants) &&
                        rawParticipants.some((p) => !p || typeof p.id !== 'string' || p.id === '');
                    if (needsIds) {
                        setItem(STORAGE_KEY, {
                            participants: parsed.participants,
                            assignments: parsed.assignments,
                            timestamp: Date.now(),
                        });
                    }
                }
                setParticipants(parsed ? parsed.participants : []);
                setAssignments(parsed ? parsed.assignments : []);
                // State written before duplicate-name validation can hydrate with
                // two identical names, which would make the assignments ambiguous.
                setError(duplicateNameError((parsed?.participants ?? []).map((p) => p.name)));
            } catch {
                removeItem(STORAGE_KEY);
            }
        };
        readStoredState();

        // Another tab persists the whole list, so mirror its writes instead of
        // overwriting them with this tab's stale copy.
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === STORAGE_KEY) readStoredState();
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, [hydrated]);

    const commit = (newParticipants: Participant[], newAssignments: Assignment[]) => {
        setParticipants(newParticipants);
        setAssignments(newAssignments);
        const saved = setItem(STORAGE_KEY, {
            participants: newParticipants,
            assignments: newAssignments,
            timestamp: Date.now(),
        });
        // Keep the session usable, but never let the user believe a list that
        // only lives in memory is persisted. A successful write clears it, so
        // the banner always tracks the current state.
        setError(
            saved
                ? duplicateNameError(newParticipants.map((p) => p.name))
                : 'Die Wichtel-Liste konnte nicht gespeichert werden. Sie geht beim Neuladen verloren.'
        );
    };

    const readLatest = (): {participants: Participant[]; assignments: Assignment[]} => {
        try {
            const parsed = parseWichtelnStorage(getItem<unknown>(STORAGE_KEY));
            if (parsed) return parsed;
        } catch {
            // Fall back to the in-memory state when storage is unavailable.
        }
        return {participants, assignments};
    };

    const fillForm = (participant?: Participant) => {
        setEditingId(participant?.id ?? null);
        setNewName(participant?.name ?? '');
        setNewProfileUrl(participant?.profileUrl ?? '');
        setFormErrors({});
    };

    const resetForm = () => fillForm();

    const nameErrorFor = (list: Participant[], excludeId?: string) =>
        validateName(newName) ??
        validateUniqueName(list.filter((p) => p.id !== excludeId).map((p) => p.name), newName);

    const validateForm = (list: Participant[], excludeId?: string): boolean => {
        const nameError = nameErrorFor(list, excludeId);
        const profileError = validateProfileUrl(newProfileUrl);
        setFormErrors({name: nameError, profileUrl: profileError});
        return !nameError && !profileError;
    };

    const addParticipant = () => {
        const current = readLatest();
        if (!validateForm(current.participants)) return;

        if (
            current.assignments.length > 0 &&
            !confirm('Die bestehenden Zuordnungen werden zurückgesetzt. Fortfahren?')
        ) {
            return;
        }

        // The confirm dialog blocks; another tab may have written meanwhile.
        const latest = readLatest();
        const latestNameError = nameErrorFor(latest.participants);
        if (latestNameError) {
            setFormErrors({name: latestNameError, profileUrl: null});
            return;
        }

        const participant: Participant = {
            id: crypto.randomUUID(),
            name: newName.trim(),
            profileUrl: newProfileUrl.trim(),
        };
        commit([...latest.participants, participant], []);
        resetForm();
    };

    const updateParticipant = (id: string) => {
        const latest = readLatest();
        if (!validateForm(latest.participants, id)) return;

        const updated = latest.participants.map((p) =>
            p.id === id
                ? {...p, name: newName.trim(), profileUrl: newProfileUrl.trim()}
                : p
        );
        commit(updated, latest.assignments);
        resetForm();
    };

    const deleteParticipant = (id: string) => {
        const name = participants.find((p) => p.id === id)?.name ?? 'Teilnehmer';
        const message = assignments.length > 0
            ? `"${name}" löschen? Die bestehenden Zuordnungen werden dabei zurückgesetzt.`
            : `"${name}" löschen?`;
        if (!confirm(message)) return;

        // The confirm dialog blocks; re-read so a concurrent tab's write survives.
        commit(readLatest().participants.filter((p) => p.id !== id), []);
        if (editingId === id) resetForm();
    };

    const handleShuffle = () => {
        const latest = readLatest();
        const duplicateError = duplicateNameError(latest.participants.map((p) => p.name));
        if (duplicateError) {
            setError(duplicateError);
            return;
        }
        if (latest.participants.length < 2) {
            setError('Mindestens 2 Teilnehmer für die Zuordnung erforderlich.');
            return;
        }
        commit(latest.participants, shuffleAndAssign(latest.participants));
    };

    const handleResetAssignments = () => {
        if (!confirm('Zuordnungen zurücksetzen?')) return;
        commit(readLatest().participants, []);
    };

    const handleClearAll = () => {
        if (!confirm('Alle Daten löschen? Dies kann nicht rückgängig gemacht werden.'))
            return;
        setParticipants([]);
        setAssignments([]);
        resetForm();
        setError(null);
        removeItem(STORAGE_KEY);
    };

    const header = (
        <header className={styles.header}>
            <h1 className={styles.title}>Wichteln</h1>
            <p className={styles.subtitle}>
                Organisiere deine Wichtelrunde — Teilnehmer verwalten,
                zufällig zuordnen und Ergebnisse exportieren.
            </p>
        </header>
    );

    if (!hydrated) {
        // The storage-backed form needs the browser, but the page itself does
        // not: render the heading (and a hint) so crawlers and no-JS readers
        // do not get an empty main.
        return (
            <div className={styles.page}>
                {header}
                <p className={styles.subtitle}>Teilnehmerliste und Auslosung benötigen JavaScript.</p>
            </div>
        );
    }

    // Duplicate names make the name-based assignment list and export ambiguous.
    const hasDuplicateNames = duplicateNameError(participants.map((p) => p.name)) !== null;
    const participantMap = new Map(participants.map((p) => [p.id, p]));

    return (
        <div className={styles.page}>
            {header}

            {error && (
                <div className={styles.errorBanner} role="alert">
                    {error}
                    <button
                        type="button"
                        className={styles.errorClose}
                        onClick={() => setError(null)}
                        aria-label="Schließen"
                    >
                        ×
                    </button>
                </div>
            )}

            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    {editingId ? 'Teilnehmer bearbeiten' : 'Teilnehmer hinzufügen'}
                </h2>
                <form
                    className={styles.form}
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (editingId) {
                            updateParticipant(editingId);
                        } else {
                            addParticipant();
                        }
                    }}
                >
                    <Input
                        id="wichteln-name"
                        label="Name"
                        value={newName}
                        onChange={(v) => {
                            setNewName(v);
                            setFormErrors((prev) => ({
                                ...prev,
                                name: validateName(v),
                            }));
                        }}
                        placeholder="z.B. Max Mustermann"
                        required
                        error={formErrors.name}
                    />
                    <Input
                        id="wichteln-profile-url"
                        label="Profil-URL (Steam / GOG)"
                        type="url"
                        value={newProfileUrl}
                        onChange={(v) => {
                            setNewProfileUrl(v);
                            setFormErrors((prev) => ({
                                ...prev,
                                profileUrl: validateProfileUrl(v),
                            }));
                        }}
                        placeholder="https://steamcommunity.com/id/... oder https://www.gog.com/u/..."
                        error={formErrors.profileUrl}
                    />
                    <div className={styles.formActions}>
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={!!formErrors.name || !!formErrors.profileUrl}
                        >
                            {editingId ? 'Speichern' : 'Hinzufügen'}
                        </Button>
                        {editingId && (
                            <Button
                                variant="secondary"
                                onClick={resetForm}
                                type="button"
                            >
                                Abbrechen
                            </Button>
                        )}
                    </div>
                </form>
            </section>

            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>
                    Teilnehmer ({participants.length})
                </h2>
                {participants.length === 0 ? (
                    <EmptyState message="Füge den ersten Teilnehmer hinzu, um zu starten." />
                ) : (
                    <ul className={styles.participantList}>
                        {participants.map((p) => (
                            <li key={p.id} className={styles.participantItem}>
                                <div className={styles.participantInfo}>
                                    <span className={styles.participantName}>
                                        {p.name}
                                    </span>
                                    {p.profileUrl && (
                                        <a
                                            href={p.profileUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.participantSteam}
                                        >
                                            Profil
                                        </a>
                                    )}
                                </div>
                                <div className={styles.participantActions}>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() => fillForm(p)}
                                        aria-label={`${p.name} bearbeiten`}
                                    >
                                        Bearbeiten
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.actionButtonDanger}
                                        onClick={() => deleteParticipant(p.id)}
                                        aria-label={`${p.name} löschen`}
                                    >
                                        Löschen
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className={styles.section}>
                <h2 className={styles.sectionTitle}>Aktionen</h2>
                <div className={styles.actionGroup}>
                    <Button
                        variant="primary"
                        onClick={handleShuffle}
                        disabled={participants.length < 2}
                    >
                        Shuffle &amp; Zuordnen
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={() => downloadMarkdown(participants, assignments)}
                        disabled={assignments.length === 0 || hasDuplicateNames}
                    >
                        Als Markdown exportieren
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={handleResetAssignments}
                        disabled={assignments.length === 0}
                    >
                        Zuordnungen zurücksetzen
                    </Button>
                    <Button
                        variant="secondary"
                        onClick={handleClearAll}
                        disabled={participants.length === 0 && assignments.length === 0}
                    >
                        Alle Daten löschen
                    </Button>
                </div>
                {participants.length < 2 && (
                    <p className={styles.hint}>
                        Mindestens 2 Teilnehmer für die Zuordnung erforderlich.
                    </p>
                )}
            </section>

            {assignments.length > 0 && !hasDuplicateNames && (
                <section className={styles.section}>
                    <h2 className={styles.sectionTitle}>Zuordnungen</h2>
                    <p className={styles.hint}>
                        Diese Liste ist nur für die Organisation gedacht. Lade für jeden
                        Teilnehmer eine eigene Datei herunter, um die Zuordnung geheim zu halten.
                    </p>
                    <ul className={styles.assignmentList}>
                        {assignments.map((a) => {
                            const giver = participantMap.get(a.giverId);
                            const receiver = participantMap.get(a.receiverId);
                            if (!giver || !receiver) return null;
                            return (
                                <li key={a.giverId} className={styles.assignmentItem}>
                                    <span className={styles.assignmentGiver}>
                                        {giver.name}
                                    </span>
                                    <span className={styles.assignmentArrow}>→</span>
                                    <span className={styles.assignmentReceiver}>
                                        {receiver.name}
                                    </span>
                                    <button
                                        type="button"
                                        className={styles.actionButton}
                                        onClick={() =>
                                            downloadMarkdownForGiver(participants, assignments, a.giverId)
                                        }
                                        aria-label={`Eigene Datei für ${giver.name} herunterladen`}
                                    >
                                        Eigene Datei
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}
        </div>
    );
}
