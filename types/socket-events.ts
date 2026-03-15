/*
  Shared Socket.IO event and payload types.
  Keep these small and explicit so the template is easy to reuse.
*/

export type SocketMessage = {
    id: string;
    text: string;
    sentAt: string;
    from: string;
};

export type ClientToServerEvents = {
    message: (payload: SocketMessage) => void;
};

export type ServerToClientEvents = {
    message: (payload: SocketMessage) => void;
};
