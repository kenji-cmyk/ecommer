# Runway · Try the Look

Frontend React + TypeScript chạy bằng Vite ở cổng 5173. Backend SAP CAP Node.js chạy ở cổng 4004, cung cấp trang danh sách API và các endpoint OData V4.

Frontend nằm trong `frontend/src`. Component giao diện dùng `.tsx` trong `components`, hai trang nằm trong `pages`, hook quản lý bag trong `hooks` và các hàm gọi OData nằm trong `api`. `frontend/index.html` là entry để React mount vào `#root`. Bộ điều khiển chuyển động của carousel nằm trong `lib/runway.ts`.

## Chạy local

Dùng Node.js 22.16 trở lên và npm, chạy lần đầu:

```sh
npm install
npm run db:init
npm run dev
```

Mở [Runway](http://localhost:5173/) hoặc [dashboard kho](http://localhost:5173/admin/). Vite tự cập nhật khi sửa TypeScript và proxy request /odata đến CAP.

[Trang API](http://localhost:4004/) liệt kê các service và entity được expose cùng liên kết metadata. Có thể chạy riêng bằng `npm run dev:frontend` và `npm run dev:backend`.

Lệnh `db:init` tạo SQLite và nạp lại dữ liệu mẫu, dùng khi khởi tạo hoặc đặt lại dữ liệu local.

## Đăng nhập và phân quyền

Mở `/` hoặc `/login` để đăng nhập. Các tài khoản mẫu sau chỉ được tạo trong môi trường development:

| Tài khoản | Mật khẩu local | Vai trò | Quyền |
| --- | --- | --- | --- |
| `user` | `User123!` | User | Xem Runway, chọn sản phẩm và dùng styling bag |
| `admin` | `Admin123!` | Admin | Các quyền của User và xem dashboard kho `/admin/` |

Catalog yêu cầu vai trò `User` hoặc `Admin`; toàn bộ Inventory yêu cầu `Admin`, bao gồm metadata và batch. Quyền được kiểm tra bằng `@requires` ở backend theo [cơ chế phân quyền của SAP CAP](https://cap.cloud.sap/docs/guides/security/authorization), cùng với chặn trang và ẩn liên kết quản trị ở frontend. API trả 401 khi chưa đăng nhập, 403 khi thiếu quyền. Các API dữ liệu vẫn chỉ đọc.

Đăng nhập dùng cookie HttpOnly, SameSite=Lax, hết hạn sau 8 giờ; production thêm Secure. Đăng xuất hủy phiên trên server. Mật khẩu được kiểm tra bằng scrypt; không lưu mật khẩu hoặc vai trò dùng để cấp quyền trong localStorage. Styling bag được lưu riêng theo tài khoản. Giới hạn đăng nhập là 10 lần sai trong 15 phút theo IP; đăng nhập thành công đặt lại bộ đếm.

Phiên được giữ trong bộ nhớ của một backend: khởi động lại sẽ yêu cầu đăng nhập lại. Cấu hình này dùng cho local hoặc một instance; triển khai nhiều instance cần chuyển session sang kho lưu chung.

Production không dùng tài khoản mẫu và không còn auth `dummy`. Trước khi chạy, cấu hình `RUNWAY_AUTH_USERS` bằng một JSON array có các trường `id`, `name`, `role` (`User`/`Admin`) và `passwordHash`. Định dạng hash là `scrypt:<salt hex 32 ký tự>:<hash hex 128 ký tự>`; tạo hash bằng `npm run auth:hash`, cung cấp mật khẩu qua stdin. Ví dụ cấu trúc cấu hình:

```json
[{"id":"your-admin","name":"Administrator","role":"Admin","passwordHash":"scrypt:<salt>:<hash>"}]
```

Cấu hình `RUNWAY_FRONTEND_ORIGINS` là danh sách origin được phép, phân cách bằng dấu phẩy. Local mặc định cho phép `http://localhost:5173` và `http://127.0.0.1:5173`. Production dùng HTTPS và frontend/API cùng site (hoặc reverse proxy) để cookie SameSite hoạt động. Không đưa cấu hình tài khoản thật vào source control.

Chạy `npm run test:auth` để kiểm tra đăng nhập, các vai trò, giả mạo phiên/vai trò, đăng xuất, hết hạn phiên, CORS/CSRF và giới hạn đăng nhập.

## Dữ liệu và API

Schema và các view cùng dùng namespace `cmna.ruway`. `srv/services.cds` import schema bằng alias `db`, các view thống kê bằng alias `reporting`. Catalog đánh dấu `@cds.redirection.target: true` và khai báo `redirected to` cho các association; các view thống kê và projection Inventory dùng `@cds.redirection.target: false` để không được chọn làm đích tự động. Chi tiết cú pháp: [SAP CAP association redirection](https://cap.cloud.sap/docs/cds/cdl#using-cds-redirection-target-annotations).

Tên CSV trong `db/data` có tiền tố `cmna.ruway-`. Với database local từ namespace cũ `runway`, dừng backend rồi chạy `npm run db:migrate:namespace` trước khi khởi động lại. Lệnh này sao lưu SQLite vào thư mục tạm `ecommer-migrations`, đổi tên các bảng và tạo lại view trong một transaction, đồng thời kiểm tra toàn bộ dữ liệu trước/sau. Chạy lại trên database đã chuyển đổi sẽ không thay đổi dữ liệu. Database mới vẫn khởi tạo bằng `npm run db:init`.

| Entity | Dữ liệu |
| --- | --- |
| Looks | Tên, thứ tự, ảnh model và mức giảm giá |
| LookItems | Sản phẩm trong look, thứ tự và tọa độ pin |
| Products | Tên, giá USD, ảnh, danh mục và liên kết cửa hàng |
| Variants | Mã biến thể, size và số lượng tồn |

Catalog nằm tại `/odata/v4/catalog`. Inventory nằm tại `/odata/v4/inventory` với các view Summary, ProductStock và VariantStock. Cả hai service đều chỉ đọc và yêu cầu đăng nhập theo quyền ở trên. Dữ liệu mẫu gồm 6 look, 9 sản phẩm và 45 biến thể. Số lượng tồn là dữ liệu minh họa. Styling bag lưu trên trình duyệt theo từng tài khoản.

## Build và SAP BTP

```sh
npm run build
```

Build kiểm tra TypeScript và tạo frontend trong `dist`. CAP được biên dịch vào `gen/srv`, HANA HDI vào `gen/db`. Backend phục vụ trang danh sách API và OData. Frontend cần hosting riêng có proxy /odata đến backend.

File `mta.yaml` khai báo CAP, HDI deployer và HDI container. Với Cloud MTA Build Tool, GNU Make, CF CLI, MultiApps và Cloud Foundry space có HANA Cloud cùng entitlement hana/hdi-shared:

```sh
mbt build
cf deploy mta_archives/runway-catalog_1.0.0.mtar
```

Các CSV trong db/data được đóng gói cho HDI để tạo catalog demo.

Frontend API origin mặc định là cổng 4004 trên cùng hostname với frontend. Đặt VITE_API_BASE_URL trong frontend/.env.local để thay đổi; origin frontend tương ứng cũng cần có trong RUNWAY_FRONTEND_ORIGINS.
