const fs = require("fs");
const assert = require("assert");
const payload = JSON.parse(fs.readFileSync("data/majors-2026.json", "utf8"));
const majors = payload.majors;
const normalize = (value) => String(value || "").toLowerCase().replace(/\s+/g, "");
const filter = ({ query = "", discipline = "all", category = "all", attr = "all" }) => {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  return majors.filter((major) => {
    if (discipline !== "all" && major.disciplineCode !== discipline) return false;
    if (category !== "all" && major.categoryCode !== category) return false;
    if (attr !== "all" && major.attr !== attr) return false;
    const haystack = normalize([
      major.code, major.name, major.discipline, major.disciplineCode,
      major.category, major.categoryCode, major.attr, major.degree, major.oldCode,
    ].join(" "));
    return terms.every((term) => haystack.includes(term));
  });
};

assert.equal(payload.meta.edition, "2026");
assert.equal(majors.length, 883, "2026 catalog should contain 883 majors");
assert.equal(new Set(majors.map((major) => major.code)).size, majors.length, "major codes must be unique");
assert.equal(new Set(majors.map((major) => major.categoryCode)).size, 93, "catalog should contain 93 categories");
assert.equal(new Set(majors.map((major) => major.disciplineCode)).size, 13, "catalog should contain 13 disciplines");
assert.equal(filter({ query: "计算机科学与技术" })[0]?.code, "080901");
assert.equal(filter({ query: "080901" })[0]?.name, "计算机科学与技术");
assert(filter({ query: "人工智能" }).some((major) => major.code === "080717T"));
assert.equal(filter({ discipline: "08" }).length, 293);
assert(filter({ category: "0807" }).every((major) => major.categoryCode === "0807"));
assert(filter({ attr: "特设·国家控制" }).every((major) => major.attr === "特设·国家控制"));
assert.equal(filter({ query: "工学 人工智能" }).length, 1);
assert.equal(filter({ query: "重庆不存在专业" }).length, 0);
assert(majors.some((major) => major.oldCode === "101015TK"));
console.log(`PASS: ${majors.length} majors, 13 disciplines, 93 categories, search/filter assertions passed`);
