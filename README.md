# Runway · Try the Look

Frontend React + TypeScript chạy bằng Vite ở cổng 5173. Backend SAP CAP Node.js chạy ở cổng 4004, cung cấp trang danh sách API và các endpoint OData V4.

Frontend nằm trong `frontend/src`. Component giao diện dùng `.tsx` trong `components`, hai trang nằm trong `pages`, hook quản lý bag trong `hooks` và các hàm gọi OData nằm trong `api`. `frontend/index.html` là entry để React mount vào `#root`. Bộ điều khiển chuyển động của carousel nằm trong `lib/runway.ts`.

## Chạy local

Dùng Node.js 22 và npm, chạy lần đầu:

```sh
npm install
npm run db:init
npm run dev
```

Mở [Runway](http://localhost:5173/) hoặc [dashboard kho](http://localhost:5173/admin/). Vite tự cập nhật khi sửa TypeScript và proxy request /odata đến CAP.

[Trang API](http://localhost:4004/) liệt kê các service và entity được expose cùng liên kết metadata. Có thể chạy riêng bằng `npm run dev:frontend` và `npm run dev:backend`.

Lệnh `db:init` tạo SQLite và nạp lại dữ liệu mẫu, dùng khi khởi tạo hoặc đặt lại dữ liệu local.

## Dữ liệu và API

| Entity | Dữ liệu |
| --- | --- |
| Looks | Tên, thứ tự, ảnh model và mức giảm giá |
| LookItems | Sản phẩm trong look, thứ tự và tọa độ pin |
| Products | Tên, giá USD, ảnh, danh mục và liên kết cửa hàng |
| Variants | Mã biến thể, size và số lượng tồn |

Catalog nằm tại `/odata/v4/catalog`. Inventory nằm tại `/odata/v4/inventory` với các view Summary, ProductStock và VariantStock. Cả hai service đều chỉ đọc và truy cập ẩn danh. Dữ liệu mẫu gồm 6 look, 8 sản phẩm và 41 biến thể. Số lượng tồn là dữ liệu minh họa. Styling bag lưu trên trình duyệt.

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

Frontend API origin defaults to http://localhost:4004. Set VITE_API_BASE_URL in frontend/.env.local to override it. CAP development CORS supports requests from the Vite origin.
