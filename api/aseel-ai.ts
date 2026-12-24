import { handleAseelRequest, type ApiRequest, type ApiResponse } from '../src/lib/aseelApiHandler.mjs';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    await handleAseelRequest(req, res);
  } catch {
    // Never expose internal error messages, stacks, or environment details.
    res.status(500).json({
      ok: false,
      error: 'Unable to process the assistant request right now.',
      code: 'internal_error',
    });
  }
}
