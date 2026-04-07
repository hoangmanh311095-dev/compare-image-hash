/**
 * Đây là entrypoint để Vercel map file này thành endpoint `/api`.
 * Chúng ta chỉ re-export Express app đã được khai báo trong file gốc.
 */
import express_app from '../index'

export default express_app
