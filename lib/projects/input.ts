import { z } from 'zod'

/** Server-made project ids only: `p` + 32 hex chars. Anything else (objects included) never reaches Prisma. */
export const projectIdSchema = z.string().regex(/^p[0-9a-f]{32}$/)
