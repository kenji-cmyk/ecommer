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

## Deploy bằng Docker với SQLite

Docker image chạy frontend đã build và CAP chung một process ở cổng `4004`.
Frontend production mặc định gọi API cùng origin; không cần mở cổng `5173`.
SQLite nằm tại `/app/data/db.sqlite` và được lưu trong named volume `runway-data`.
Lần khởi động đầu tạo schema và nạp CSV mẫu. Các lần khởi động sau giữ nguyên
database hiện có, không chạy lại lệnh reset dữ liệu.

### Chuẩn bị tài khoản và domain

Build image từ thư mục gốc:

```sh
docker build -t runway-catalog:latest .
```

Tạo hash mật khẩu bằng `npm run auth:hash`, hoặc dùng image vừa build nếu server
không cài Node.js:

```sh
docker run --rm -i --entrypoint node runway-catalog:latest scripts/hash-password.cjs
```

Nhập mật khẩu qua stdin rồi kết thúc input (Ctrl+D trên Linux/macOS;
Ctrl+Z rồi Enter trên Windows). Sao chép `.env.docker.example` thành `.env`:

```sh
cp .env.docker.example .env
```

Trong PowerShell dùng `Copy-Item .env.docker.example .env`. Sửa `.env` với domain
HTTPS thực tế và hash vừa tạo, ví dụ cấu trúc:

```dotenv
RUNWAY_FRONTEND_ORIGINS=https://runway.example.com
RUNWAY_AUTH_USERS='[{"id":"admin","name":"Administrator","role":"Admin","passwordHash":"scrypt:<salt>:<hash>"}]'
RUNWAY_BIND_ADDRESS=127.0.0.1
RUNWAY_PORT=4004
```

Thay toàn bộ `scrypt:<salt>:<hash>` bằng kết quả thực. Có thể thêm tài khoản `User`
vào cùng JSON array. File `.env` không được commit và không được đưa vào image.

### Khởi động và cập nhật

```sh
docker compose up -d --build
docker compose ps
docker compose logs -f runway
```

Cấu hình reverse proxy trên server chuyển tiếp domain HTTPS đến
`http://127.0.0.1:4004`. Origin phải khớp `RUNWAY_FRONTEND_ORIGINS` vì đăng nhập
production dùng cookie `Secure`. Nếu reverse proxy ở container khác, đặt hai
service cùng Docker network và dùng upstream `http://runway:4004`.

Healthcheck dùng `/health`. Image chạy bằng user `node`, chỉ cài dependency
production ở runtime, không chứa database local hay tài khoản development.
Khi cập nhật code, chạy lại `docker compose up -d --build`; named volume vẫn giữ
dữ liệu. `docker compose down` giữ volume, còn `docker compose down -v` xóa cả
database. Nếu schema CDS thay đổi, cần sao lưu và chạy migration riêng trước
khi cập nhật; startup chỉ khởi tạo database mới.

Database local hiện tại không được tự động đưa vào volume: volume mới dùng dữ
liệu CSV trong `db/data`. Phiên đăng nhập nằm trong bộ nhớ nên người dùng cần
đăng nhập lại sau khi restart container. Cấu hình này chạy một instance.

## CI/CD lên server bằng GitHub Actions

Workflow nằm ở `.github/workflows/ci-cd.yml`:

- Pull request vào `main`: cài dependency, tạo database CI, chạy test, build frontend
  và Docker image. Không SSH vào server.
- Push vào `main` hoặc chọn **Actions → CI/CD → Run workflow** trên nhánh `main`:
  sau khi các bước trên thành công, chuyển image qua SSH và cập nhật service `runway`.
- Mỗi image có tag là commit SHA. Server không cần build code hoặc đăng nhập registry.
  Workflow dùng runner Linux x64; server cần chạy Docker Linux x64 tương ứng.

### Chuẩn bị server một lần

Server cần có Bash, SSH, Docker và Docker Compose hỗ trợ `up --wait --wait-timeout`.
Tài khoản SSH phải chạy được `docker ps` không cần nhập mật khẩu sudo, và có quyền
ghi vào `/opt/myapp/ecommer/ecommer`. Cần có sẵn container `runway` được tạo bằng
Compose, file `compose.yaml`, `.env`, và volume SQLite đã khởi tạo.

Nếu đã sửa JSON tài khoản bằng `.env.auth`, giữ nguyên file đó trên server.
Script tự đọc `.env.auth` khi tồn tại. Đặt `RUNWAY_FRONTEND_ORIGINS=https://fptu.tech`
trong `.env`. Caddy đang chuyển tiếp đến cổng `4004` tiếp tục phục vụ container mới.

Tạo một SSH key riêng cho pipeline trên máy quản trị tin cậy:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/runway-actions -C github-actions-ecommer
```

Để passphrase trống cho key này. Thêm nội dung file `runway-actions.pub` vào
`/home/deploy/.ssh/authorized_keys` trên server. Nội dung file `runway-actions`
là private key để cấu hình GitHub Secret, không commit vào repo.

### Cấu hình trên GitHub

Vào repository **Settings → Secrets and variables → Actions → Secrets** và thêm:

| Secret | Nội dung |
| --- | --- |
| `DEPLOY_HOST` | IP public thực tế của server, ví dụ `163.223.9.251` |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_SSH_KEY` | Toàn bộ private key, gồm dòng BEGIN/END |
| `DEPLOY_KNOWN_HOSTS` | Host key SSH đã xác minh của server |

Lấy host key trực tiếp trên server qua phiên SSH quản trị đang tin cậy. Với cổng
SSH mặc định `22` và IP trên, chạy:

```sh
printf '163.223.9.251 '
cat /etc/ssh/ssh_host_ed25519_key.pub
```

Sao chép cả dòng kết quả vào `DEPLOY_KNOWN_HOSTS`. Nếu dùng cổng khác `22`, phần đầu
phải là `[IP]:PORT`, ví dụ `[163.223.9.251]:2222`. Pipeline bật kiểm tra host key,
không tự tin cậy key nhận được qua mạng trong lúc deploy.

Trong tab **Variables**, có thể thêm:

| Variable | Mặc định |
| --- | --- |
| `DEPLOY_PORT` | `22` |
| `DEPLOY_PATH` | `/opt/myapp/ecommer/ecommer` |

Sau khi cấu hình, commit và push các file pipeline lên `main`. Xem log trong tab
**Actions**. Secret ứng dụng, tài khoản đăng nhập và database được giữ trên server.

### Cập nhật và rollback

Script `scripts/deploy.sh` đọc project và tên volume thực tế từ container hiện có,
gắn đúng volume đó vào image mới, kiểm tra tài khoản trước khi đổi container, rồi
chờ healthcheck tối đa 120 giây. Nếu container mới không healthy, script chạy lại
image cũ và vẫn báo workflow thất bại để có thể kiểm tra nguyên nhân.

Triển khai một container có thể gián đoạn ngắn và làm mất phiên đăng nhập đang
lưu trong bộ nhớ. Rollback chỉ đổi image; thay đổi schema CDS cần migration và
kế hoạch rollback database riêng.

Các bản release được lưu ở `.deploy/releases/<commit-sha>`, image cũ được giữ để
rollback. Archive image của lần deploy thành công được xóa để giảm dung lượng.
Sau khi dùng CI/CD, không chạy lại `docker compose up --build` theo cấu hình cũ vì
nó có thể đổi container về image `latest`. Nếu cần thao tác thủ công với đúng bản
đang chạy (giả sử server có `.env.auth`), dùng đầy đủ cấu hình:

```sh
docker compose --env-file .env --env-file .env.auth --env-file .deploy/current.env \
  -f compose.yaml -f .deploy/compose.deploy.yaml ps
```

Thay `ps` bằng `restart runway` hoặc `logs -f runway` khi cần. Bỏ phần
`--env-file .env.auth` nếu server không có file này.

Tham khảo: [Node.js trên GitHub Actions](https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs),
[Docker Compose up và healthcheck](https://docs.docker.com/reference/cli/docker/compose/up/).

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
