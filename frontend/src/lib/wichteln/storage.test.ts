import {describe, expect, test} from 'vitest';

import {parseWichtelnStorage} from './storage';

const validPayload = {
    participants: [
        {id: 'a', name: 'Anna', profileUrl: 'https://steamcommunity.com/id/anna'},
        {id: 'b', name: 'Ben', profileUrl: ''},
    ],
    assignments: [
        {giverId: 'a', receiverId: 'b'},
        {giverId: 'b', receiverId: 'a'},
    ],
};

describe('parseWichtelnStorage', () => {
    test('accepts and normalizes a fully consistent payload', () => {
        const parsed = parseWichtelnStorage(validPayload);
        expect(parsed).not.toBeNull();
        expect(parsed?.participants).toHaveLength(2);
        expect(parsed?.assignments).toHaveLength(2);
    });

    test('accepts empty assignments', () => {
        const parsed = parseWichtelnStorage({...validPayload, assignments: []});
        expect(parsed).not.toBeNull();
        expect(parsed?.assignments).toEqual([]);
    });

    test('migrates legacy participants without ids and with steamProfileUrl', () => {
        const parsed = parseWichtelnStorage({
            participants: [{name: 'Anna', steamProfileUrl: 'https://steamcommunity.com/id/anna'}],
            assignments: [],
        });
        expect(parsed).not.toBeNull();
        expect(parsed?.participants).toEqual([
            {
                id: expect.any(String),
                name: 'Anna',
                profileUrl: 'https://steamcommunity.com/id/anna',
            },
        ]);
    });

    test('clears hydrated profile URLs that fail validation', () => {
        const parsed = parseWichtelnStorage({
            participants: [
                {id: 'a', name: 'Anna', profileUrl: 'https://evil.example/phish'},
                {id: 'b', name: 'Ben', profileUrl: 'javascript:alert(1)'},
                {id: 'c', name: 'Cara', profileUrl: 'https://www.gog.com/u/cara'},
            ],
            assignments: [],
        });
        expect(parsed?.participants.map((participant) => participant.profileUrl)).toEqual([
            '',
            '',
            'https://www.gog.com/u/cara',
        ]);
    });

    const ben = {id: 'b', name: 'Ben', profileUrl: ''};
    const people = (...participants: unknown[]) => ({participants, assignments: []});
    const assigned = (...assignments: unknown[]) => ({participants: validPayload.participants, assignments});

    test.each<[string, unknown]>([
        ['a partial assignment set', assigned({giverId: 'a', receiverId: 'b'})],
        ['a null payload', null],
        ['a string payload', 'nope'],
        ['a number payload', 42],
        ['non-array assignments', {participants: [], assignments: 'nope'}],
        ['missing participants', {assignments: []}],
        ['a null participant', people(null, ben)],
        ['a string participant', people('anna', ben)],
        ['a participant without a name', people({id: 'a'}, ben)],
        ['a blank participant name', people({id: 'a', name: '   ', profileUrl: ''})],
        ['a numeric participant id', people({id: 7, name: 'Anna', profileUrl: ''})],
        ['duplicate participant ids', people({id: 'a', name: 'Anna', profileUrl: ''}, {...ben, id: 'a'})],
        ['a null assignment', assigned(null)],
        ['an assignment without a receiver', assigned({giverId: 'a'})],
        ['an unknown receiver', assigned({giverId: 'a', receiverId: 'ghost'})],
        ['an unknown giver', assigned({giverId: 'ghost', receiverId: 'a'})],
        ['a self-assignment', assigned({giverId: 'a', receiverId: 'a'})],
        ['a participant giving more than once', assigned({giverId: 'a', receiverId: 'b'}, {giverId: 'a', receiverId: 'a'})],
        ['a participant receiving more than once', {
            participants: [{id: 'a', name: 'Anna', profileUrl: ''}, ben, {id: 'c', name: 'Cara', profileUrl: ''}],
            assignments: [{giverId: 'a', receiverId: 'c'}, {giverId: 'b', receiverId: 'c'}],
        }],
    ])('rejects %s', (_label, payload) => {
        expect(parseWichtelnStorage(payload)).toBeNull();
    });
});
