import { pino, type DestinationStream, type Logger } from 'pino';

// Blueprint 4.5 redaction list. Email masking at info level is handled where emails are logged.
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'password',
  'token',
  'refreshToken',
  'raw_body',
  '*.password',
  '*.token',
  '*.refreshToken',
  '*.raw_body',
];

export function createLogger(level: string, destination?: DestinationStream): Logger {
  const options = { level, redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } };
  return destination ? pino(options, destination) : pino(options);
}
