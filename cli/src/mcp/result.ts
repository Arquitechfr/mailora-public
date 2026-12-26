import { MailoraError } from '@mailora/sdk';
import { VaultError } from '@mailora/sdk/vaults';
import type { CallToolResult, McpServer, ToolAnnotations } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { UsageError } from '../io.js';

export interface ToolContext {
  /** Opened on the first call, then kept: only what changed is read again. */
  vaults: () => Promise<import('@mailora/sdk/vaults').Vaults>;
  /** The user started the server with `--reveal-secrets`. */
  reveal: boolean;
  readOnly: boolean;
  /** Local folder open to downloads and uploads, `null` without `--folder`. */
  folder: string | null;
}

export const json = (value: Record<string, unknown>): CallToolResult => ({
  structuredContent: value,
  content: [{ type: 'text', text: JSON.stringify(value) }],
});

/** Known errors are written for the assistant. Anything else could hold a secret: only its kind goes out. */
function failure(error: unknown): CallToolResult {
  const known = error instanceof VaultError || error instanceof MailoraError || error instanceof UsageError;
  const system = (error as NodeJS.ErrnoException | null)?.code;
  const text = known ? error.message : system ? `Failed on this computer (${system}).` : 'Unexpected error.';
  return { isError: true, content: [{ type: 'text', text }] };
}

interface Tool<Shape extends z.ZodRawShape> {
  name: string;
  title: string;
  description: string;
  input: Shape;
  /** Default: reads only. */
  writes?: 'adds' | 'changes';
}

/** Registers a tool, unless it writes and the server is read-only. */
export function addTool<Shape extends z.ZodRawShape>(server: McpServer, context: ToolContext, tool: Tool<Shape>, handler: (input: z.infer<z.ZodObject<Shape>>) => Promise<CallToolResult>): void {
  if (tool.writes && context.readOnly) return;
  const annotations: ToolAnnotations = {
    title: tool.title,
    readOnlyHint: !tool.writes,
    destructiveHint: tool.writes === 'changes',
    openWorldHint: false,
  };
  const schema = z.object(tool.input);
  server.registerTool(tool.name, { title: tool.title, description: tool.description, inputSchema: schema, annotations }, async (input: unknown) => {
    try {
      return await handler(schema.parse(input));
    } catch (error) {
      return failure(error);
    }
  });
}
