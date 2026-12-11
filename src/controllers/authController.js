const { validateSignUpData } = require("../utils/validation");
const bcrypt = require("bcrypt");
const User = require("../models/user");

const isProd = process.env.NODE_ENV === "production";
const cookieOptions = {
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    sameSite: isProd ? "none" : "lax",
    secure: isProd,
};

const signup = async (req, res) => {
    try {
        validateSignUpData(req);
        const { firstName, lastName, emailId, password } = req.body;
        // fallback to 10 if process.env.SALT_ROUNDS is missing or invalid
        const saltRounds = parseInt(process.env.SALT_ROUNDS) || 10;
        const passwordHash = await bcrypt.hash(password, saltRounds);

        const user = new User({
            firstName, lastName, emailId, password: passwordHash
        });

        const signUpUser = await user.save();
        const token = await user.getJWT();

        res.cookie("token", token, cookieOptions);
        res.json({ message: "Sign Up successfully", signUpUser });

    } catch (err) {
        res.status(400).json({error : err.message});
    }
};

const login = async (req, res) => {
    try {
        const { emailId, password } = req.body;
        const user = await User.findOne({ emailId: emailId });
        if (!user) {
            throw new Error("Invalid Credentials");
        }

        const isPasswordValid = await user.validatePassword(password);
        if (!isPasswordValid) {
            throw new Error("Invalid Credentials");
        }

        const token = await user.getJWT();

        res.cookie("token", token,cookieOptions);
        res.json({
            message: "Login Successfully",
            user: user
        });

    } catch (err) {
        res.status(401).json({ error: err.message });
    }
};

const logout = (req, res) => {
    res.clearCookie("token", {
        httpOnly: true,
        sameSite: isProd ? "none" : "lax",
        secure: isProd,
    });
    res.send("Logout successfully!!");
};

module.exports = { signup, login, logout };
