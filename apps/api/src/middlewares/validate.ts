import type { NextFunction, Request, Response } from 'express';
import type { AnyZodObject, ZodEffects } from 'zod';
import { AppError } from '../utils/errors';

type ValidationSchema = AnyZodObject | ZodEffects<AnyZodObject>;

export function validate(
  schema: ValidationSchema,
  target: 'body' | 'query' | 'params' = 'body'
) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', details));
    }

    req[target] = result.data;
    return next();
  };
}
