import type { EngineError, ErrorCode, IneligibleReason } from './types';
export class EngineException extends Error {
  readonly error: EngineError;
  constructor(error: EngineError) { super(`${error.code}: ${error.message}`); this.name = 'EngineException'; this.error = error; }
}
export function engineError(code: ErrorCode, message: string, reasons?: IneligibleReason[]): EngineError {
  return reasons ? { code, message, reasons } : { code, message };
}
