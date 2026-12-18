import { z } from 'zod'

export class EnvError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnvError'
  }
}

const nonNegativeInt = z.string().regex(/^\d+$/)

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
    CLERK_SECRET_KEY: z.string().min(1),
    CREDITS_PERSONAL_MONTHLY: nonNegativeInt.optional(),
    CREDITS_ORG_MONTHLY: nonNegativeInt.optional(),
    CREDITS_WELCOME_BONUS: nonNegativeInt.optional(),
    CLOUDINARY_BUDGET_PAUSE_PERCENT: nonNegativeInt
      .refine((v) => Number(v) >= 1 && Number(v) <= 100)
      .optional(),
    RECEIPT_STUCK_MINUTES: nonNegativeInt.refine((v) => Number(v) >= 1).optional(),
    CLOUDINARY_URL: z.string().optional(),
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: z.string().optional(),
    NEXT_PUBLIC_CLOUDINARY_API_KEY: z.string().optional(),
    UPLOADS_PER_USER_PER_DAY: nonNegativeInt.refine((v) => Number(v) >= 1).optional(),
    ADMUVO_FAKE_PROVIDERS: z.literal('1').optional(),
    VERCEL_ENV: z.string().optional(),
    CRON_SECRET: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.VERCEL_ENV === 'production' && !value.CRON_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['CRON_SECRET'], message: 'required in production' })
    }
    if (value.ADMUVO_FAKE_PROVIDERS === '1' && value.VERCEL_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['ADMUVO_FAKE_PROVIDERS'], message: 'not allowed in production' })
    }
    if (value.VERCEL_ENV === 'production' && value.ADMUVO_FAKE_PROVIDERS !== '1' && !value.CLOUDINARY_URL) {
      ctx.addIssue({ code: 'custom', path: ['CLOUDINARY_URL'], message: 'required in production' })
    }
  })

export type Env = z.infer<typeof envSchema>

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((i) => String(i.path[0])))]
    throw new EnvError('Missing or invalid env vars: ' + names.join(', '))
  }
  return result.data
}
