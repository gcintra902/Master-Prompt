import type { Request, Response, NextFunction } from "express";

export interface ReplitUser {
  id: string;
  name: string;
  profileImage: string;
  url: string;
}

export function getUserFromHeaders(req: Request): ReplitUser | null {
  const userId = req.headers["x-replit-user-id"] as string | undefined;
  const userName = req.headers["x-replit-user-name"] as string | undefined;

  if (!userId || !userName) {
    return null;
  }

  return {
    id: userId,
    name: userName,
    profileImage: req.headers["x-replit-user-profile-image"] as string || "",
    url: req.headers["x-replit-user-url"] as string || "",
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = getUserFromHeaders(req);
  if (!user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  (req as any).user = user;
  next();
}
