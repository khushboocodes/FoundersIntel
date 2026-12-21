import { prisma } from "../lib/prisma.js";
import { emitUserEvent } from "../plugins/socket.js";

export async function createNotification(params: {
  organizationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string;
}) {
  const notification = await prisma.notification.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      link: params.link ?? null,
    },
  });

  emitUserEvent(params.userId, "notification:new", notification);
  return notification;
}
