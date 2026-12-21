import { io, type Socket } from "socket.io-client";
import type { QueryClient } from "@tanstack/react-query";
import { API_BASE_URL, getApiAccessToken } from "./api";
import { toast } from "sonner";

let socket: Socket | null = null;
let joinedOrgId: string | null = null;

export function connectRealtimeSocket(queryClient: QueryClient, organizationId: string | null) {
  const token = getApiAccessToken();
  if (!token) return;

  if (!socket) {
    socket = io(API_BASE_URL || undefined, {
      auth: { token },
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    socket.on("tasks:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    });

    socket.on("funding:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["funding"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    });

    socket.on("finance:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    });

    socket.on("strategy:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["strategy"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    });

    socket.on("cfo:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["cfo"] });
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
    });

    socket.on("fundraising:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["fundraising"] });
      void queryClient.invalidateQueries({ queryKey: ["funding"] });
    });

    socket.on("intelligence:changed", () => {
      void queryClient.invalidateQueries({ queryKey: ["intelligence"] });
    });

    socket.on("dashboard:refresh", () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    });

    socket.on("notification:new", (notif: { title?: string }) => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (notif?.title) {
        toast.info(notif.title);
      }
    });
  }

  if (organizationId && joinedOrgId !== organizationId) {
    if (joinedOrgId) {
      socket.emit("org:leave", joinedOrgId);
    }
    socket.emit("org:join", organizationId);
    joinedOrgId = organizationId;
  }
}

export function disconnectRealtimeSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    joinedOrgId = null;
  }
}
