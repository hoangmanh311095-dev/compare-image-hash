"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const axios_1 = __importDefault(require("axios"));
const fs_1 = __importDefault(require("fs"));
const imghash_1 = __importDefault(require("imghash"));
const path_1 = __importDefault(require("path"));
const express_1 = __importDefault(require("express"));
/**
 * Tạo Express app để có thể chạy local và đồng thời export sang Vercel.
 */
const app = (0, express_1.default)();
/**
 * Thư mục gốc của app test.
 * Khi chạy từ mã TypeScript là thư mục `test`, khi chạy bản build sẽ là `test/dist`.
 */
const app_root_directory = path_1.default.resolve(__dirname, path_1.default.basename(__dirname) === 'dist' ? '..' : '.');
/**
 * File local chứa API key riêng để giới hạn người có thể gọi app.
 */
const api_key_file_path = path_1.default.join(app_root_directory, '.api-key');
/**
 * Middleware này giúp Express tự động parse JSON body thành object JavaScript.
 */
app.use(express_1.default.json());
/**
 * Chuẩn hóa giá trị string từ input.
 * Nếu không phải string thì trả về chuỗi rỗng.
 */
function get_string_value(value) {
    return typeof value === 'string' ? value.trim() : '';
}
/**
 * Chuẩn hóa giá trị number.
 * Hỗ trợ trường hợp client gửi number trực tiếp hoặc gửi string.
 */
function get_number_value(value, default_value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim()) {
        /**
         * Giá trị number sau khi parse từ input dạng string.
         */
        const parsed_number = Number(value);
        if (Number.isFinite(parsed_number))
            return parsed_number;
    }
    return default_value;
}
/**
 * Đọc API key từ biến môi trường hoặc từ file local.
 * Ưu tiên biến môi trường để có thể override khi cần deploy.
 */
function load_api_key() {
    /**
     * API key được truyền qua biến môi trường khi chạy app.
     */
    const api_key_from_env = get_string_value(process.env.APP_API_KEY);
    if (api_key_from_env)
        return api_key_from_env;
    try {
        /**
         * API key đọc từ file local nằm cạnh app.
         */
        const api_key_from_file = fs_1.default.readFileSync(api_key_file_path, 'utf8');
        return get_string_value(api_key_from_file);
    }
    catch {
        return '';
    }
}
/**
 * API key hợp lệ mà server sẽ dùng để xác thực request.
 */
const server_api_key = load_api_key();
/**
 * Lấy ra API key do client gửi lên.
 * Hỗ trợ header `x-api-key`, query/body `apiKey` và bearer token.
 */
function get_request_api_key(req) {
    /**
     * API key lấy từ header `x-api-key`.
     */
    const api_key_from_header = Array.isArray(req.headers['x-api-key'])
        ? get_string_value(req.headers['x-api-key'][0])
        : get_string_value(req.headers['x-api-key']);
    if (api_key_from_header)
        return api_key_from_header;
    /**
     * API key lấy từ header Authorization theo format Bearer.
     */
    const authorization_header = Array.isArray(req.headers.authorization)
        ? get_string_value(req.headers.authorization[0])
        : get_string_value(req.headers.authorization);
    if (authorization_header.toLowerCase().startsWith('bearer ')) {
        return get_string_value(authorization_header.slice('bearer '.length));
    }
    /**
     * Nguồn dữ liệu đầu vào, lấy từ query hoặc body tùy theo HTTP method.
     */
    const input_source = req.method === 'GET' ? req.query : req.body;
    return get_string_value(input_source?.apiKey);
}
/**
 * Middleware kiểm tra API key trước khi cho phép request đi tiếp.
 */
function ensure_api_key(req, res, next) {
    if (!server_api_key) {
        console.error(`[api-key] Missing APP_API_KEY and missing local key file at ${api_key_file_path}`);
        return res.status(500).json({
            message: 'Server API key is not configured',
        });
    }
    /**
     * API key được client gửi kèm theo request hiện tại.
     */
    const request_api_key = get_request_api_key(req);
    if (request_api_key !== server_api_key) {
        return res.status(401).json({
            message: 'Invalid API key',
        });
    }
    return next();
}
app.use(ensure_api_key);
/**
 * Tính Hamming distance giữa 2 chuỗi hash.
 * Mỗi vị trí khác nhau giữa 2 hash sẽ được cộng thêm 1.
 */
function hamming_distance(hash_1, hash_2) {
    /**
     * Biến lưu tổng số ký tự khác nhau giữa 2 chuỗi hash.
     */
    let distance = 0;
    /**
     * Biến chạy qua từng vị trí của chuỗi hash để so sánh ký tự tương ứng.
     */
    for (let index = 0; index < hash_1.length; index++) {
        if (hash_1[index] !== hash_2[index])
            distance++;
    }
    return distance;
}
/**
 * Tải ảnh từ URL và sinh perceptual hash bằng thư viện imghash.
 * Kiểu hash này phù hợp để so sánh ảnh theo mức độ giống nhau về mặt hình ảnh.
 */
async function hash_from_url(url) {
    /**
     * Mốc thời gian bắt đầu để đo thời gian xử lý của lần hash hiện tại.
     */
    const start_time = Date.now();
    /**
     * Kết quả tải ảnh từ URL dưới dạng dữ liệu nhị phân.
     */
    const response = await axios_1.default.get(url, {
        responseType: 'arraybuffer',
        timeout: 5000,
    });
    /**
     * Chuyển dữ liệu nhị phân thành Buffer để imghash xử lý.
     */
    const image_buffer = Buffer.from(response.data);
    /**
     * Giá trị perceptual hash được sinh ra từ ảnh đã tải về.
     */
    const image_hash = await imghash_1.default.hash(image_buffer, 16);
    console.log(`[hash_from_url] ${url} took ${Date.now() - start_time}ms`);
    return image_hash;
}
/**
 * So sánh 2 ảnh bằng perceptual hash.
 * Nếu distance nhỏ hơn threshold thì xem như 2 ảnh tương đồng.
 */
async function compare_images(url_1, url_2, threshold = 10) {
    /**
     * Mốc thời gian bắt đầu để tính tổng thời gian so sánh 2 ảnh.
     */
    const start_time = Date.now();
    /**
     * Xử lý hash song song để giảm tổng thời gian cho request.
     */
    const [hash_1, hash_2] = await Promise.all([
        hash_from_url(url_1),
        hash_from_url(url_2),
    ]);
    /**
     * Khoảng cách Hamming giữa 2 giá trị hash của ảnh.
     */
    const distance = hamming_distance(hash_1, hash_2);
    /**
     * Tổng thời gian xử lý của toàn bộ tác vụ so sánh ảnh.
     */
    const duration_ms = Date.now() - start_time;
    console.log(`[compare_images] total took ${duration_ms}ms`);
    /**
     * Giữ response key cũ để client đang dùng không bị ảnh hưởng.
     */
    return {
        hash1: hash_1,
        hash2: hash_2,
        dist: distance,
        threshold,
        isSimilar: distance < threshold,
        durationMs: duration_ms,
    };
}
/**
 * Lấy dữ liệu đầu vào từ query string nếu là GET.
 * Các method khác sẽ ưu tiên đọc từ JSON body.
 * Bên ngoài API vẫn giữ tên field là url1/url2 để không phá backward compatibility.
 */
function get_compare_input(req) {
    /**
     * Nguồn dữ liệu đầu vào, lấy từ query hoặc body tùy theo HTTP method.
     */
    const input_source = req.method === 'GET' ? req.query : req.body;
    return {
        url_1: get_string_value(input_source?.url1),
        url_2: get_string_value(input_source?.url2),
        threshold: get_number_value(input_source?.threshold, 10),
    };
}
/**
 * Lấy dữ liệu đầu vào cho API hash ảnh.
 * Bên ngoài API giữ tên field là `url` để client gửi lên đơn giản hơn.
 */
function get_hash_input(req) {
    /**
     * Nguồn dữ liệu đầu vào, lấy từ query hoặc body tùy theo HTTP method.
     */
    const input_source = req.method === 'GET' ? req.query : req.body;
    return {
        url: get_string_value(input_source?.url),
    };
}
/**
 * Dùng một endpoint duy nhất và cho phép mọi HTTP method đi qua đây.
 * Mục tiêu là đơn giản hóa API, trong khi vẫn hỗ trợ GET và POST cho việc test.
 */
app.all('/compare-images', async (req, res) => {
    try {
        /**
         * Bộ dữ liệu đầu vào đã được chuẩn hóa từ request.
         */
        const { url_1, url_2, threshold } = get_compare_input(req);
        /**
         * Cần bắt buộc có đủ 2 URL mới có thể so sánh được.
         */
        if (!url_1 || !url_2) {
            return res.status(400).json({
                message: 'url1 and url2 are required',
            });
        }
        /**
         * Kết quả cuối cùng sau khi hoàn tất so sánh 2 ảnh.
         */
        const result = await compare_images(url_1, url_2, threshold);
        return res.json(result);
    }
    catch (error) {
        /**
         * Ghi log để debug các tình huống timeout, URL không hợp lệ, hoặc lỗi xử lý ảnh.
         */
        console.error(`[${req.method} /compare-images]`, error);
        return res.status(500).json({
            message: error instanceof Error ? error.message : 'Internal server error',
        });
    }
});
/**
 * API chuyên dùng để hash một ảnh từ URL và trả về kết quả hash.
 * Endpoint này phù hợp khi chỉ cần lưu hash hoặc kiểm tra hash độc lập.
 */
app.all('/hash-image', async (req, res) => {
    try {
        /**
         * Bộ dữ liệu đầu vào đã được chuẩn hóa từ request.
         */
        const { url } = get_hash_input(req);
        /**
         * Cần bắt buộc có URL ảnh để thực hiện tạo hash.
         */
        if (!url) {
            return res.status(400).json({
                message: 'url is required',
            });
        }
        /**
         * Mốc thời gian bắt đầu để đo thời gian xử lý của toàn bộ API hash ảnh.
         */
        const start_time = Date.now();
        /**
         * Giá trị hash của ảnh sau khi tải về và xử lý xong.
         */
        const image_hash = await hash_from_url(url);
        /**
         * Tổng thời gian xử lý của API hash ảnh.
         */
        const duration_ms = Date.now() - start_time;
        return res.json({
            url,
            hash: image_hash,
            durationMs: duration_ms,
        });
    }
    catch (error) {
        /**
         * Ghi log để debug các tình huống timeout, URL không hợp lệ, hoặc lỗi xử lý ảnh.
         */
        console.error(`[${req.method} /hash-image]`, error);
        return res.status(500).json({
            message: error instanceof Error ? error.message : 'Internal server error',
        });
    }
});
if (require.main === module) {
    /**
     * Khi chạy local, file này tự khởi động HTTP server.
     * Khi deploy Vercel, app sẽ được import từ file trong thư mục `api`, nên nhánh này không chạy.
     */
    const port = Number(process.env.PORT) || 3000;
    app.listen(port, () => {
        console.log(`Server is running on http://localhost:${port}`);
        console.log(`[api-key] Protected by key from ${api_key_file_path}`);
    });
}
/**
 * Export app để Vercel có thể sử dụng như một serverless handler.
 */
exports.default = app;
