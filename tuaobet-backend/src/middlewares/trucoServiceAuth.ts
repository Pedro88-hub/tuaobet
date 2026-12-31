import { Request, Response, NextFunction } from 'express';

export function trucoServiceAuth(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.TRUCO_SERVICE_SECRET;
  const got = req.header('x-truco-service-secret');
  if (!expected || got !== expected) {
    return res.status(401).json({ code: 'INVALID' });
  }
  next();
}