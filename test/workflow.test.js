const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const crypto = require("node:crypto");
const mysql = require("mysql2/promise");

// Opt in with VILLA_RUN_DB_TESTS=1. Every write goes to a newly created, disposable schema.
test("quản trị, vòng đời đơn, lịch giữ chỗ và hoàn tiền", {skip: process.env.VILLA_RUN_DB_TESTS !== "1"}, async t => {
  const user = process.env.VILLA_TEST_DB_USER || "root";
  const password = process.env.VILLA_TEST_DB_PASSWORD || "";
  const schema = "villa_regression_" + crypto.randomBytes(8).toString("hex");
  const management = await mysql.createConnection({host:"localhost",user,password,multipleStatements:true});
  let server, pool, created = false;
  try {
    await management.query("CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",[schema]);
    created = true;
    await management.query("USE ??",[schema]);
    const ddl = fs.readFileSync(require.resolve("../villa_booking.sql"),"utf8").split("USE villa_booking;");
    assert.equal(ddl.length,2);
    await management.query(ddl[1]);
    Object.assign(process.env,{DB_HOST:"localhost",DB_PORT:"3306",DB_USER:user,DB_PASSWORD:password,
      DB_NAME:schema,SESSION_SECRET:crypto.randomBytes(32).toString("hex")});
    pool = require("../src/config/db");
    const { initializeBookingHistory } = require("../src/config/booking-history");
    const [[villa]] = await management.query("SELECT * FROM villas WHERE slug='demo-villa-binh-minh'");
    // Simulate an order created before the history table existed.
    await management.query(`INSERT INTO bookings (booking_code,villa_id,customer_name,customer_email,customer_phone,check_in,check_out,guests,status,total_price,created_at)
      VALUES ('legacy',?,'Legacy','legacy@example.invalid','000','2020-04-01','2020-04-02',1,'completed',1000000,'2020-04-01')`, [villa.id]);
    await initializeBookingHistory();
    const { hashPassword } = require("../src/config/passwords");
    const app = require("../app");
    server = await new Promise(ok => {const s = app.listen(0,"127.0.0.1",() => ok(s));});
    const base = "http://127.0.0.1:" + server.address().port;
    const pass = crypto.randomBytes(16).toString("hex");
    async function request(path, expected, cookie, form) {
      const response = await fetch(base+path,{method:form?"POST":"GET",redirect:"manual",
        headers:cookie?{cookie}:{},body:form?new URLSearchParams(form):undefined});
      const body = await response.text();
      assert.equal(response.status,expected,path+" "+body.slice(0,80));
      return {body,cookie:response.headers.get("set-cookie")?.split(";")[0]};
    }
    async function account(role,label) {
      const email = label+"@example.invalid";
      const [row] = await management.query("INSERT INTO users (full_name,email,password,role) VALUES (?,?,?,?)",
        [label,email,await hashPassword(pass),role]);
      const login = await request("/login",302,null,{email,password:pass});
      return {id:row.insertId,cookie:login.cookie};
    }
    const admin = await account("admin","admin");
    const customer = await account("customer","customer");
    const other = await account("customer","other");
    await request("/admin/users/lock/"+admin.id,409,admin.cookie,{});
    async function revenueMonths(query) {
      const { body } = await request("/admin"+query,200,admin.cookie);
      return JSON.parse(decodeURIComponent(body.match(/data-monthly-revenue="([^"]+)"/)[1]));
    }
    const months = await revenueMonths("");
    assert.equal(months.length,6);
    assert.ok(months.every(row=>Number(row.revenue)===0));
    assert.deepEqual((await revenueMonths("?start_date=2020-04-01&end_date=2020-05-31"))
      .map(row=>[row.month,Number(row.revenue)]),[["04/2020",1000000],["05/2020",0]]);
    await request("/admin",403,customer.cookie);
    await request("/my-bookings",401,null);
    const year = new Date().getUTCFullYear()+2;
    const form = {villa_id:villa.id,customer_name:"Guest",customer_email:"customer@example.invalid",note:"Đến muộn",payment_method:"bank_transfer",
      customer_phone:"0000000000",guests:2,check_in:year+"-04-08",check_out:year+"-04-10"};
    const { priceForStay } = require("../src/controllers/booking");
    form.total_price = priceForStay(villa,form.check_in,form.check_out).toFixed(2);
    async function changeVilla(overrides) {
      const values = {...villa,...overrides};
      await request("/admin/villas/edit/"+villa.id,302,admin.cookie,values);
    }
    function reviewedForm(html) {
      const bookingForm = html.match(/<form action="\/booking\/create"[\s\S]*?<\/form>/)[0];
      return Object.fromEntries([...bookingForm.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(m => [m[1],m[2]]));
    }
    async function bookingCount() {
      const [[row]] = await management.query("SELECT COUNT(*) AS n FROM bookings");
      return row.n;
    }
    await request("/villa-detail/"+villa.id,200,customer.cookie);
    const addressEdit = {...villa, address:"Địa chỉ thử"};
    delete addressEdit.location;
    await request("/admin/villas/edit/"+villa.id,302,admin.cookie,addressEdit);
    const [[savedAddress]] = await management.query("SELECT location,address FROM villas WHERE id=?",[villa.id]);
    assert.deepEqual(savedAddress,{location:villa.location,address:addressEdit.address});
    await request("/admin/villas/add",400,admin.cookie,{...villa,max_guests:0});
    await request("/admin/villas/edit/"+villa.id,400,admin.cookie,{...villa,max_guests:"2.5"});
    await changeVilla({status:"unavailable"});
    await request("/villa-detail/"+villa.id,404,customer.cookie);
    await changeVilla({price_per_night:3900000, weekend_price:3900000});
    const firstReview = await request("/booking/create",409,customer.cookie,form);
    assert.match(firstReview.body,/Giá đặt phòng đã thay đổi/);
    assert.ok(firstReview.body.includes(Number(form.total_price).toLocaleString("vi-VN")));
    const first = reviewedForm(firstReview.body);
    const profile = await fetch(base+"/account/update",{method:"POST",redirect:"manual",
      headers:{cookie:customer.cookie},body:new URLSearchParams({full_name:"Customer",review_id:first.review_id})});
    assert.equal(profile.status,303);
    const reviewPath = profile.headers.get("location");
    assert.equal(reviewPath,"/booking/review/"+first.review_id);
    assert.deepEqual(reviewedForm((await request(reviewPath,200,customer.cookie)).body),first);
    await request(reviewPath,302,other.cookie);
    assert.equal(first.total_price,"8580000.00");
    assert.equal(first.note,form.note);
    await changeVilla({price_per_night:3500000, weekend_price:3500000});
    const secondReview = await request("/booking/create",409,customer.cookie,first);
    const accepted = reviewedForm(secondReview.body);
    assert.equal(accepted.total_price,"7700000.00");
    assert.equal(await bookingCount(),1);
    const expiredForm = {...form,total_price:accepted.total_price};
    async function makeOrder(submitted) {
      await request("/booking/create",302,customer.cookie,submitted);
      const [[order]] = await management.query("SELECT * FROM bookings ORDER BY id DESC LIMIT 1");
      return order;
    }
    const expired = await makeOrder(expiredForm);
    await management.query("UPDATE bookings SET created_at=NOW()-INTERVAL 25 HOUR WHERE id=?",[expired.id]);
    assert.match((await request("/my-bookings",200,customer.cookie)).body,/Hết hạn giữ chỗ/);
    await request("/admin/bookings/confirm/"+expired.id,409,admin.cookie,{});
    const b = await makeOrder(accepted);
    assert.equal(b.total_price,accepted.total_price);
    assert.equal(b.note,form.note);
    assert.equal(b.payment_method,"bank_transfer");
    await request("/booking/create",409,customer.cookie,accepted);
    assert.ok((await request("/my-bookings",200,customer.cookie)).body.includes(b.booking_code));
    assert.ok(!(await request("/my-bookings",200,other.cookie)).body.includes(b.booking_code));
    await request("/my-bookings/"+b.id+"/cancel",404,other.cookie,{});
    await changeVilla({name:"Villa đổi tên",location:"Địa điểm mới",price_per_night:9900000});
    await initializeBookingHistory();
    const [[legacy]] = await management.query("SELECT h.* FROM booking_villa_history h JOIN bookings b ON b.id=h.booking_id WHERE b.booking_code='legacy'");
    assert.equal(legacy.villa_name,villa.name);
    assert.equal(legacy.price_per_night,villa.price_per_night);
    const mine = (await request("/my-bookings",200,customer.cookie)).body;
    assert.ok(mine.includes(villa.name) && mine.includes(villa.location) && !mine.includes("Villa đổi tên"));
    const adminHistory = (await request("/admin/bookings",200,admin.cookie)).body;
    assert.ok(adminHistory.includes('data-villa-name="'+villa.name+'"') && !adminHistory.includes("Villa đổi tên"));
    assert.ok(adminHistory.includes('data-villa-price="3.500.000 VNĐ / đêm"'));
    await request("/admin/villas/delete/"+villa.id,302,admin.cookie,{});
    await request("/villa-detail/"+villa.id,404);
    await request("/booking/create",409,other.cookie,form);
    await request("/admin/bookings/confirm/"+b.id,302,admin.cookie,{});
    await request("/admin/bookings/complete/"+b.id,409,admin.cookie,{});
    await request("/admin/bookings/paid/"+b.id,302,admin.cookie,{});
    await request("/my-bookings/"+b.id+"/cancel",302,customer.cookie,{});
    assert.match((await request("/my-bookings",200,customer.cookie)).body,/Chờ hoàn tiền/);
    const refund = () => request("/admin/bookings/refund/"+b.id,302,admin.cookie,{});
    await Promise.all([refund(),refund()]);
    const [ledger] = await management.query("SELECT status,amount FROM payments WHERE booking_id=? ORDER BY id",[b.id]);
    assert.deepEqual(ledger.map(row=>row.status),["paid","refunded"]);
    assert.equal(ledger[0].amount,ledger[1].amount);
    assert.equal(ledger[0].amount,accepted.total_price);
    await request("/admin/bookings/delete/"+b.id,409,admin.cookie,{});
    const [[history]]=await management.query("SELECT b.status,b.payment_status,v.name FROM bookings b JOIN villas v ON b.villa_id=v.id WHERE b.id=?",[b.id]);
    assert.equal(history.status,"cancelled");assert.equal(history.payment_status,"refunded");assert.ok(history.name);
    await request("/admin/bookings",200,admin.cookie);
    await request("/admin",200,admin.cookie);
    assert.match((await request("/my-bookings",200,customer.cookie)).body,/Đã hoàn tiền/);
    const chat = await request("/chat/send",200,customer.cookie,{message:"Tìm villa ở Sa Pa cho 2 người"});
    assert.match(JSON.parse(chat.body).aiReply,/Chưa tìm thấy/);
    const chatKnown = await request("/chat/send",200,customer.cookie,{message:"Tim villa o Phu Quoc cho 2 nguoi"});
    assert.match(JSON.parse(chatKnown.body).aiReply,/Villa Nắng Mai/);
    const poolChat = await request("/chat/send",200,customer.cookie,{message:"Tìm villa hồ bơi tại Hội An cho 2 người"});
    const { conversationId,aiReply } = JSON.parse(poolChat.body);
    assert.match(aiReply,/Villa Hiên Nắng/);
    assert.doesNotMatch(aiReply,/Villa Vườn Dừa/);
    const resort = await request("/chat/send",200,other.cookie,{message:"Villa nghi duong o Hoi An duoi 3 trieu"});
    assert.match(JSON.parse(resort.body).aiReply,/Villa Vườn Dừa/);
    assert.doesNotMatch(JSON.parse(resort.body).aiReply,/Villa Hiên Nắng/);
    const noMatch = await request("/chat/send",200,other.cookie,{message:"Villa bể bơi tại Hội An dưới 3 triệu"});
    assert.match(JSON.parse(noMatch.body).aiReply,/Chưa tìm thấy villa phù hợp/);
    const badge = async (actor,n) => {
      const html = (await request("/",200,actor.cookie)).body;
      assert.deepEqual([...html.matchAll(/class="support-badge">(\d+)</g)].map(m=>Number(m[1])), n ? [n,n] : []);
    };
    await badge(admin,5);
    await badge(customer,3);
    const preview = await request("/admin/messages/"+conversationId+"?preview=1",200,admin.cookie);
    const unread = JSON.parse(preview.body).messages.filter(message=>message.sender_type==="customer");
    await badge(admin,5);
    const mark = await fetch(base+"/admin/messages/"+conversationId+"/read",{method:"POST",
      headers:{cookie:admin.cookie,"Content-Type":"application/json"},body:JSON.stringify({ids:[unread[0].id]})});
    assert.equal(mark.status,204);
    await badge(admin,4);
    await request("/admin/messages/"+conversationId,200,admin.cookie);
    await badge(admin,2);
    await badge(customer,3);
    const chatHistory = JSON.parse((await request("/chat/messages",200,customer.cookie)).body);
    assert.equal(chatHistory.unreadCount,0);
    assert.ok(chatHistory.messages.some(message=>message.id===JSON.parse(poolChat.body).replyId));
    await badge(customer,0);
    await request("/admin/messages/"+JSON.parse(resort.body).conversationId,200,admin.cookie);
    await badge(admin,0);
    await t.test("giá villa, slug trùng, lọc cuối tuần và hủy đơn miễn phí", async () => {
      const fixture = { name:"Villa thử giá", slug:"test-villa-pricing", max_guests:2, price_per_night:"0", weekend_price:"100" };
      const add = "/admin/villas/add";
      await request(add,400,admin.cookie,{...fixture, price_per_night:"-1"});
      await request(add,302,admin.cookie,fixture);
      const [[saved]] = await management.query("SELECT id FROM villas WHERE slug=?", [fixture.slug]);
      const edit = "/admin/villas/edit/"+saved.id;
      await request(edit,400,admin.cookie,{...fixture, weekend_price:"-1"});
      await request(add,409,admin.cookie,fixture);
      await request(edit,409,admin.cookie,{...fixture, slug:villa.slug});

      const friday = new Date(Date.UTC(year,0,1));
      friday.setUTCDate(1 + (12 - friday.getUTCDay()) % 7);
      const date = offset => new Date(friday.getTime()+86400000*offset).toISOString().slice(0,10);
      const filter = async (start,end) => {
        const query = new URLSearchParams({keyword:fixture.name,max_price:"0",check_in:date(start),check_out:date(end)});
        return (await request("/villas?"+query,200)).body.includes('href="/villa-detail/'+saved.id+'?');
      };
      assert.equal(await filter(-1,0),true);
      assert.equal(await filter(0,1),false);
      assert.equal(await filter(-1,1),false);

      const free = await makeOrder({...form,villa_id:saved.id,check_in:date(-1),check_out:date(0),total_price:"0"});
      assert.equal(free.payment_status,"not_required");
      const detail = "/villa-detail/"+saved.id;
      const dates = "?check_in="+date(-1)+"&check_out="+date(0);
      assert.match((await request(detail+dates,200)).body,/Đã có đơn trong khoảng ngày này/);
      assert.deepEqual(JSON.parse((await request(detail+"/availability"+dates,200)).body),{available:false});
      await request("/admin/bookings/confirm/"+free.id,302,admin.cookie,{});
      await request("/admin/bookings/paid/"+free.id,302,admin.cookie,{});
      await request("/my-bookings/"+free.id+"/cancel",302,customer.cookie,{});
      const [[cancelled]] = await management.query("SELECT status,payment_status FROM bookings WHERE id=?", [free.id]);
      assert.deepEqual(JSON.parse((await request(detail+"/availability"+dates,200)).body),{available:true});
      assert.deepEqual(cancelled,{status:"cancelled",payment_status:"not_required"});
      await management.query("UPDATE bookings SET payment_status='refund_pending' WHERE id=?", [free.id]);
      assert.match((await request("/my-bookings",200,customer.cookie)).body,/Đã hủy · Không cần thanh toán/);
      await request("/admin/bookings/refund/"+free.id,302,admin.cookie,{});
      const [[payments]] = await management.query("SELECT COUNT(*) AS n FROM payments WHERE booking_id=?", [free.id]);
      assert.equal(payments.n,0);
      await request(edit,302,admin.cookie,{...fixture, price_per_night:"999999999999.99"});
      await request("/booking/create",422,customer.cookie,{...form, villa_id:saved.id, check_in:date(-1), check_out:date(0), total_price:"0"});
      const [[orders]] = await management.query("SELECT COUNT(*) AS n FROM bookings WHERE villa_id=?", [saved.id]);
      assert.equal(orders.n,1);
    });
    await t.test("phân trang giữ bộ lọc và liên hệ bỏ khoảng trắng", async () => {
      const outOfRange = await fetch(base+"/villas?page=99&max_price=0",{redirect:"manual"});
      assert.equal(outOfRange.status,302);
      const target = new URL(outOfRange.headers.get("location"), base);
      assert.equal(target.searchParams.get("max_price"),"0");
      assert.equal(target.searchParams.get("page"),"1");
      const message = {full_name:" Khách thử ", email:" contact-test@example.invalid ", subject:" Giá villa ", message:"  "};
      await request("/contact",400,customer.cookie,message);
      await request("/contact",302,customer.cookie,{...message,message:" Xin tư vấn "});
      const [contacts] = await management.query("SELECT full_name,subject,message FROM contacts WHERE email=?", [message.email.trim()]);
      assert.deepEqual(contacts,[{full_name:"Khách thử",subject:"Giá villa",message:"Xin tư vấn"}]);
    });
    // Race two administrators. Their rights must still be valid under the same row locks.
    const second = await account("admin","second-admin");
    const lock = (actor,target) => fetch(base+"/admin/users/lock/"+target.id,{method:"POST",redirect:"manual",headers:{cookie:actor.cookie}});
    const results = await Promise.all([lock(admin,second),lock(second,admin)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[302,403]);
    const [[active]] = await management.query("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND status='active'");
    assert.equal(active.n,1);
  } finally {
    if (server) {server.closeAllConnections();await new Promise(ok=>server.close(ok));}
    if (pool) await pool.end();
    if (created) await management.query("DROP DATABASE ??",[schema]);
    await management.end();
  }
});
