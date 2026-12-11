const socket = require("socket.io");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const User = require("../models/user");
const { ConnectionRequest } = require("../models/connectionRequest");

const parseCookieValue = (cookieHeader = "", name) => {
    const match = cookieHeader
        .split(";")
        .map((c) => c.trim())
        .find((c) => c.startsWith(`${name}=`));
    return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
};

const getSecretRoomId = (userId, targetUserId) => {
    return crypto
        .createHash("sha256")
        .update([userId.toString(), targetUserId.toString()].sort().join("$"))
        .digest("hex");
};

const areUsersConnected = async (userId, targetUserId) => {
    return ConnectionRequest.findOne({
        status: "accepted",
        $or: [
            { fromUserId: userId, toUserId: targetUserId },
            { fromUserId: targetUserId, toUserId: userId },
        ],
    });
};

const initializeSocket = (server) => {
    const io = socket(server, {
        cors: {
            origin: process.env.CLIENT_URL || "http://localhost:5173",
            credentials: true,
        },
    });

    io.use(async (clientSocket, next) => {
        try {
            const token =
                clientSocket.handshake.auth?.token ||
                parseCookieValue(clientSocket.handshake.headers.cookie, "token");
            if (!token) {
                return next(new Error("Authentication error: Token missing"));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            const user = await User.findById(decoded._id).select("_id firstName");
            if (!user) {
                return next(new Error("Authentication error: User not found"));
            }

            clientSocket.user = user;
            next();
        } catch (err) {
            next(new Error("Authentication error: " + err.message));
        }
    });

    io.on("connection", (clientSocket) => {
        clientSocket.on("joinChat", async ({ targetUserId } = {}) => {
            try {
                const userId = clientSocket.user._id.toString();
                if (!targetUserId || userId === targetUserId.toString()) return;

                const isConnected = await areUsersConnected(userId, targetUserId);
                if (!isConnected) {
                    return clientSocket.emit("socketError", { message: "Users are not connected" });
                }

                const roomId = getSecretRoomId(userId, targetUserId);
                clientSocket.join(roomId);
            } catch (err) {
                console.error("joinChat error:", err.message);
            }
        });

        clientSocket.on("sendMessage", async ({ targetUserId, text } = {}) => {
            try {
                const userId = clientSocket.user._id.toString();
                const trimmedText = typeof text === "string" ? text.trim() : "";
                if (!targetUserId || !trimmedText) return;

                const roomId = getSecretRoomId(userId, targetUserId);
                if (!clientSocket.rooms.has(roomId)) {
                    const isConnected = await areUsersConnected(userId, targetUserId);
                    if (!isConnected) return;
                    clientSocket.join(roomId);
                }

                io.to(roomId).emit("messageReceived", {
                    firstName: clientSocket.user.firstName,
                    text: trimmedText,
                });
            } catch (err) {
                console.error("sendMessage error:", err.message);
            }
        });

        clientSocket.on("disconnect", () => { });
    });
};

module.exports = initializeSocket;