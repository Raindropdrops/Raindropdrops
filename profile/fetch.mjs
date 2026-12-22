// Reads public GitHub data only, so local and Actions runs give the same numbers.
import { mkdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("./", import.meta.url);
const { username: login } = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log("No GITHUB_TOKEN: cards will keep the last data, or say so when there is none.");
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
  return body.data;
}

const { user } = await gql(
  `query($login:String!){
    user(login:$login){
      createdAt
      repositories(ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false,first:100){
        nodes{name stargazerCount languages(first:20){edges{size node{name}}}}
      }
      contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date weekday contributionCount contributionLevel}}}}
    }
  }`,
  { login },
);

const firstYear = new Date(user.createdAt).getUTCFullYear();
const years = Array.from({ length: new Date().getUTCFullYear() - firstYear + 1 }, (_, i) => firstYear + i);
const totals = await Promise.all(years.map(async (y) => {
  const d = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{totalContributions}}}}`,
    { login, from: `${y}-01-01T00:00:00Z`, to: `${y}-12-31T23:59:59Z` },
  );
  return d.user.contributionsCollection.contributionCalendar.totalContributions;
}));

const repos = user.repositories.nodes.filter((r) => r.name !== login);
const languages = {};
for (const r of repos) for (const e of r.languages.edges) languages[e.node.name] = (languages[e.node.name] ?? 0) + e.size;
const calendar = user.contributionsCollection.contributionCalendar;
const data = {
  stats: {
    Contribs: totals.reduce((a, b) => a + b, 0),
    "Active days": calendar.weeks.flatMap((w) => w.contributionDays).filter((d) => d.contributionCount).length,
    Repos: repos.length,
    Languages: Object.keys(languages).length,
    Stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
  },
  languages,
  yearTotal: calendar.totalContributions,
  weeks: calendar.weeks.map((w) => w.contributionDays.map((d) => ({
    date: d.date, weekday: d.weekday, count: d.contributionCount,
    level: ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"].indexOf(d.contributionLevel),
  }))),
};
await mkdir(new URL("data/", dir), { recursive: true });
await writeFile(new URL("data/github.json", dir), JSON.stringify(data));
console.log("Fetched", data.stats, languages);
