const db = require("../config/db");

function normalize(value) {
  return String(value || "").toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/đ/g,"d").replace(/\s+/g," ").trim();
}

async function buildVillaAiReply(userMessage) {
  const text = normalize(userMessage);
  const guests = text.match(/(\d+)\s*(?:nguoi|khach)\b/);
  const budget = text.match(/(duoi\s+)?(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|k)\b/);
  const limit = budget && Number(budget[2].replace(",", ".")) * (["trieu","tr"].includes(budget[3]) ? 1000000 : 1000);
  const [villas] = await db.query(`SELECT name,type_id,location,max_guests,price_per_night FROM villas
    WHERE status='available' AND deleted_at IS NULL AND max_guests >= 1 ORDER BY is_featured DESC,id DESC`);
  if (!villas.length) return "Hiện chưa có villa đang nhận đặt phòng.";
  const places = [...new Set(villas.map(v => v.location).filter(Boolean))];
  const words = " " + text.replace(/[^a-z0-9]+/g," ").trim() + " ";
  const target = places.find(place => words.includes(" " + normalize(place) + " "));
  const [types] = await db.query("SELECT id,name FROM villa_types");
  const criteria = (target ? words.replace(" " + normalize(target) + " ", " ") : words)
    .replace(/\bbe boi\b/g, "ho boi");
  const requestedTypes = types.map(type => ({ id: type.id,
    phrase: normalize(type.name).replace(/^(?:villa|biet thu)\s+/,"") }))
    .filter(type => type.phrase && criteria.includes(" " + type.phrase + " "));
  // Unrecognized place names must not silently turn into nationwide recommendations.
  const remaining = requestedTypes.reduce((rest,type) => rest.replace(" " + type.phrase + " ", " "), criteria)
    .replace(/\b\d+\b/g," ").replace(/\b(tim|cho|toi|minh|can|muon|xin|goi|y|villa|biet|thu|phong|nghi|duong|gia|dinh|nhom|mot|cua|co|ho|boi|san|vuon|bien|nguoi|khach|duoi|tam|khoang|trieu|tr|nghin|k|voi|ngan|sach|bao|nhieu|nao|phu|hop|va|loai|rieng)\b/g," ").trim();
  if (!target && remaining) {
    return "Chưa tìm thấy điểm đến phù hợp. Các điểm đang có villa: " + places.join(", ") + ". Bạn muốn tìm ở đâu?";
  }
  const options = villas.filter(v => (!target || normalize(v.location) === normalize(target)) &&
    (!requestedTypes.length || requestedTypes.some(type => type.id === v.type_id)) &&
    (!guests || v.max_guests >= Number(guests[1])) &&
    (!budget || (budget[1] ? v.price_per_night < limit : v.price_per_night <= limit)));
  if (!options.length) return "Chưa tìm thấy villa phù hợp với loại villa, điểm đến, số khách và ngân sách đã chọn.";
  return options.slice(0,3).map((v,i) => `${i+1}. ${v.name} – ${v.location}, tối đa ${v.max_guests} khách, từ ${Number(v.price_per_night).toLocaleString("vi-VN")} VNĐ/đêm.`).join("\n");
}
module.exports = buildVillaAiReply;
