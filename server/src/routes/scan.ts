import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma';

export const scanRouter = Router();

const EmailItemSchema = z.object({
  email: z.string().email({ message: 'Invalid email address format' }),
  name: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  source: z.string().optional().nullable(),
});

const ScanRequestBodySchema = z.object({
  url: z.string().url({ message: 'Invalid URL format' }),
  title: z.string().optional().nullable(),
  emails: z.array(EmailItemSchema),
});

scanRouter.post('/', async (req: Request, res: Response): Promise<void> => {
  const parseResult = ScanRequestBodySchema.safeParse(req.body);

  if (!parseResult.success) {
    res.status(400).json({
      success: false,
      error: 'Invalid scan payload structure',
      details: parseResult.error.errors,
    });
    return;
  }

  const { url, title, emails } = parseResult.data;

  // Deduplicate and normalize emails
  const seenMap = new Map<string, { email: string; name?: string | null }>();
  for (const item of emails) {
    const normalized = item.email.trim().toLowerCase();
    if (!seenMap.has(normalized)) {
      seenMap.set(normalized, { email: normalized, name: item.name });
    } else {
      const existing = seenMap.get(normalized)!;
      if (!existing.name && item.name) {
        existing.name = item.name;
      }
    }
  }

  const cleanEmailList = Array.from(seenMap.values());

  try {
    const scanRecord = await prisma.scan.create({
      data: {
        url,
        pageTitle: title || null,
        emailCount: cleanEmailList.length,
        results: {
          create: cleanEmailList.map((e) => ({
            email: e.email,
            name: e.name || null,
          })),
        },
      },
      include: {
        results: true,
      },
    });

    res.status(200).json({
      success: true,
      data: {
        scanId: scanRecord.id,
        count: cleanEmailList.length,
        emails: cleanEmailList,
      },
    });
  } catch (err: any) {
    console.warn('[MailFlow Server] DB error during scan save:', err?.message || err);

    // Fallback: return success with data even if DB is unavailable locally
    res.status(200).json({
      success: true,
      data: {
        count: cleanEmailList.length,
        emails: cleanEmailList,
      },
      warning: 'Scan executed successfully, but database persistence failed or DB is offline.',
    });
  }
});
