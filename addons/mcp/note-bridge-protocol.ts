import { z } from 'zod';
import { maxNoteChars } from '../../src/shared';

export const bridgeEndpointFile = 'mcp-endpoint.json';
export const bridgeEnabledFile = 'mcp-enabled';
export const pipePrefix = '\\\\.\\pipe\\NoteSimple-';
export const requestBytes = 2 * 1024 * 1024;
export const responseBytes = 512 * 1024;
export const requestTimeoutMs = 8_000;

const tabId = z.string().min(1).max(100);
const revision = z.uuid();
const markdown = z.string().max(300_000);
export const noteInputs = {
  list_tabs: z.strictObject({}),
  read_tab: z.strictObject({ tab_id: tabId, offset: z.number().int().min(0).max(maxNoteChars).optional() }),
  create_note: z.strictObject({
    title: z.string().trim().min(1).max(160).regex(/^[^<>:"/\\|?*\x00-\x1f]+$/).optional(),
    markdown: markdown.optional(),
  }),
  append_markdown: z.strictObject({
    tab_id: tabId,
    expected_revision: revision,
    markdown: markdown.refine((value) => /\S/u.test(value), 'Enter Markdown to append.'),
  }),
};
export const noteRequest = z.discriminatedUnion('tool', [
  noteInputs.list_tabs.extend({ tool: z.literal('list_tabs') }),
  noteInputs.read_tab.extend({ tool: z.literal('read_tab') }),
  noteInputs.create_note.extend({ tool: z.literal('create_note') }),
  noteInputs.append_markdown.extend({ tool: z.literal('append_markdown') }),
]);
export type NoteRequest = z.infer<typeof noteRequest>;
export type NoteReply = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

export const endpointSchema = z.strictObject({ id: z.uuid(), token: z.string().regex(/^[0-9a-f]{64}$/) });
export const requestEnvelope = z.strictObject({ token: endpointSchema.shape.token, request: noteRequest });
