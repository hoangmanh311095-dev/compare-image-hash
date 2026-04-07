"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Đây là entrypoint để Vercel map file này thành endpoint `/api`.
 * Chúng ta chỉ re-export Express app đã được khai báo trong file gốc.
 */
const index_1 = __importDefault(require("../index"));
exports.default = index_1.default;
