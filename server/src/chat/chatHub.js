import { Server } from 'socket.io'
import { verifyToken } from '../auth/tokens.js'

export function createChatHub({ jwtSecret, clientOrigin }) {
  let io = null

  function attach(httpServer) {
    io = new Server(httpServer, { cors: { origin: [clientOrigin] }, maxHttpBufferSize: 20 * 1024 })
    io.use((socket, next) => {
      const verified = verifyToken(socket.handshake.auth?.token, jwtSecret)
      if (!verified) return next(new Error('unauthorized'))
      socket.data.userId = verified.userId
      next()
    })
    io.on('connection', (socket) => {
      socket.join('user:' + socket.data.userId)
    })
  }

  function sendToUser(userId, event, data) {
    io?.to('user:' + userId).emit(event, data)
  }

  function close() {
    if (!io) return Promise.resolve()
    return new Promise((resolve) => io.close(() => resolve()))
  }

  return { attach, sendToUser, close }
}
