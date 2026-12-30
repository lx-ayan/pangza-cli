"use strict";

/** 可选模块（init 交互 / --modules） */
const MODULES = [
  {
    id: "orm",
    label: "ORM",
    hint: "Db / Mapper / QueryWrapper / 数据源",
  },
  {
    id: "auth",
    label: "Auth",
    hint: "登录态与权限（通常配合 Redis）",
  },
  {
    id: "redis",
    label: "Redis",
    hint: "缓存 / 限流 / 锁（不强制依赖 auth）",
  },
  {
    id: "schedule",
    label: "Schedule",
    hint: "定时任务 (cron)",
  },
  {
    id: "encrypt",
    label: "Encrypt",
    hint: "AES 等加密工具",
  },
  {
    id: "validate",
    label: "Validate",
    hint: "参数校验（@Validate / NotNull / …）",
  },
];

const DB_CHOICES = [
  { value: "mysql", label: "MySQL (mysql2)" },
  { value: "postgresql", label: "PostgreSQL (pg)" },
  { value: "mssql", label: "SQL Server (mssql)" },
];

const DB_DEPS = {
  mysql: { mysql2: "^3.24.4" },
  postgresql: { pg: "^8.23.1" },
  mssql: { mssql: "^12.7.9" },
};

const DB_ENV = {
  mysql: [
    "DB_TYPE=mysql",
    "MYSQL_HOST=127.0.0.1",
    "MYSQL_PORT=3306",
    "MYSQL_USER=root",
    "MYSQL_PASSWORD=",
    "MYSQL_DATABASE=pangza",
  ],
  postgresql: [
    "DB_TYPE=postgresql",
    "PG_HOST=127.0.0.1",
    "PG_PORT=5432",
    "PG_USER=postgres",
    "PG_PASSWORD=",
    "PG_DATABASE=pangza",
  ],
  mssql: [
    "DB_TYPE=mssql",
    "MSSQL_HOST=127.0.0.1",
    "MSSQL_PORT=1433",
    "MSSQL_USER=sa",
    "MSSQL_PASSWORD=",
    "MSSQL_DATABASE=pangza",
  ],
};

/** 当前发版对应的最低 @pangza/* 版本（init 至少写入此版） */
const DEFAULT_PANGZA_VERSION = "1.2.0";

/** @param {string} a @param {string} b */
function cmpSemver(a, b) {
  const pa = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * 解析写入脚手架的 @pangza/* 版本（各分包同版发）。
 * - PANGZA_VERSION 强制指定（如本地调试）
 * - 否则取 npm latest；若低于 DEFAULT（未发齐 / 缓存旧版）则钉死 DEFAULT
 */
function resolveLatestPangzaVersion() {
  const forced = process.env.PANGZA_VERSION?.trim();
  if (forced) return forced.replace(/^\^/, "");

  try {
    const { execFileSync } = require("child_process");
    const v = execFileSync("npm", ["view", "@pangza/core", "version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15000,
    })
      .trim()
      .replace(/^v/, "");
    if (/^\d+\.\d+\.\d+/.test(v) && cmpSemver(v, DEFAULT_PANGZA_VERSION) >= 0) {
      return v;
    }
  } catch {
    // offline / registry 不可用
  }
  return DEFAULT_PANGZA_VERSION;
}

/** @param {string[]} moduleIds @param {string} [dbType] */
function resolveDependencies(moduleIds, dbType = "mysql") {
  const pangzaVer = resolveLatestPangzaVersion();
  const pangzaRange = `^${pangzaVer}`;
  console.log(`[pangza] 使用 @pangza/*@${pangzaRange}`);

  const deps = {
    "@pangza/core": pangzaRange,
    cors: "^2.8.5",
    express: "^5.2.1",
    inversify: "^8.2.3",
    "reflect-metadata": "^0.2.2",
  };
  const set = new Set(moduleIds);

  if (set.has("orm")) {
    deps["@pangza/orm"] = pangzaRange;
    Object.assign(deps, DB_DEPS[dbType] || DB_DEPS.mysql);
  }
  if (set.has("redis") || set.has("auth")) {
    deps["@pangza/redis"] = pangzaRange;
    deps.redis = "^6.2.1";
  }
  if (set.has("auth")) {
    deps["@pangza/auth"] = pangzaRange;
    deps.jsonwebtoken = "^9.0.3";
    deps.bcryptjs = "^3.0.3";
  }
  if (set.has("schedule")) {
    deps["@pangza/schedule"] = pangzaRange;
    deps["node-cron"] = "^4.6.0";
  }
  if (set.has("encrypt")) {
    deps["@pangza/encrypt"] = pangzaRange;
  }
  if (set.has("validate")) {
    deps["@pangza/validate"] = pangzaRange;
    deps.validator = "^13.15.35";
  }

  return deps;
}

/** @param {string[]} moduleIds @param {string} [dbType] */
function resolveEnvLines(moduleIds, dbType = "mysql") {
  const lines = ["PORT=5270"];
  const set = new Set(moduleIds);

  if (set.has("orm")) {
    lines.push("", "# Database", ...(DB_ENV[dbType] || DB_ENV.mysql));
  }
  if (set.has("redis") || set.has("auth")) {
    lines.push(
      "",
      "# Redis",
      "REDIS_HOST=127.0.0.1",
      "REDIS_PORT=6379",
      "REDIS_PASSWORD=",
    );
  }
  if (set.has("auth")) {
    lines.push("", "# Auth", "JWT_SECRET=change-me");
  }
  return lines;
}

/** @param {string[]} moduleIds */
function resolveDirs(moduleIds) {
  const dirs = ["src"];
  const set = new Set(moduleIds);
  if (set.has("orm")) {
    dirs.push("src/entity", "src/mapper", "src/service", "src/controller");
  } else {
    dirs.push("src/controller");
  }
  if (set.has("schedule")) dirs.push("src/schedule");
  return dirs;
}

const DB_YAML = {
  mysql: {
    type: "mysql",
    port: 3306,
    user: "root",
    database: "pangza",
  },
  postgresql: {
    type: "postgresql",
    port: 5432,
    user: "postgres",
    database: "pangza",
  },
  mssql: {
    type: "sqlserver",
    port: 1433,
    user: "sa",
    database: "pangza",
  },
};

/**
 * 生成 application.yaml（默认 server.port=5270）
 * @param {string[]} moduleIds
 * @param {string} [dbType]
 */
function generateApplicationYaml(moduleIds, dbType = "mysql") {
  const set = new Set(moduleIds);
  const lines = [
    "# Generated by pangza init",
    "# profile: PANGZA_PROFILE / APP_ENV / NODE_ENV → development",
    "",
    "server:",
    "  port: 5270",
    "  trustProxy: false",
  ];

  if (set.has("redis") || set.has("auth")) {
    lines.push(
      "",
      "redis:",
      "  host: 127.0.0.1",
      "  port: 6379",
      '  password: ""',
      "  db: 0",
      '  keyPrefix: "pangza:"',
      "  mode: standalone",
    );
  }

  if (set.has("orm")) {
    const db = DB_YAML[dbType] || DB_YAML.mysql;
    lines.push(
      "",
      "datasource:",
      "  default:",
      `    type: ${db.type}`,
      "    host: 127.0.0.1",
      `    port: ${db.port}`,
      `    user: ${db.user}`,
      '    password: ""',
      `    database: ${db.database}`,
      "    connectionLimit: 10",
      "",
      "orm:",
      "  logicDelete: false",
      "  logicDeleteField: delete_flag",
      "  logicDeleteValue: 1",
      "  logicNotDeleteValue: 0",
      "  idType: ASSIGN_ID",
      "  mapUnderscoreToCamelCase: true",
      "  mapperLocations: []",
      "  sqlLog:",
      "    enabled: false",
    );
  }

  if (set.has("encrypt")) {
    lines.push("", "# encrypt: 见 @pangza/encrypt");
  }

  if (set.has("schedule")) {
    lines.push("", "# schedule: 任务放 src/schedule，由 Application.scan 加载");
  }

  if (set.has("auth")) {
    lines.push(
      "",
      "# auth: jwtSecret 等可在 Auth({ ... }) 传入，或后续扩展 yaml",
    );
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * 生成 main.ts：按需 EnableRedis / EnableOrm / Auth
 * @param {string[]} moduleIds
 */
function generateMainTs(moduleIds) {
  const set = new Set(moduleIds);

  const imports = [
    'import "reflect-metadata";',
    'import cors from "cors";',
    'import { json, urlencoded } from "express";',
    'import { Application, Logger } from "@pangza/core";',
  ];

  if (set.has("orm")) {
    imports.push('import { EnableOrm } from "@pangza/orm";');
  }
  if (set.has("redis") || set.has("auth")) {
    imports.push('import Redis, { EnableRedis } from "@pangza/redis";');
  }
  if (set.has("auth")) {
    imports.push('import Auth from "@pangza/auth";');
  }

  const notes = [];
  if (set.has("schedule")) {
    notes.push(
      "// Schedule: 在 src/schedule 写任务类，依赖 @pangza/schedule",
    );
  }
  if (set.has("encrypt")) {
    notes.push('// Encrypt: import { AESUtil } from "@pangza/encrypt"');
  }
  if (set.has("validate")) {
    notes.push(
      '// Validate: import { Validate, NotNull } from "@pangza/validate"',
    );
  }

  const chain = [
    'Application.registry(Logger({ level: "info" }))',
    "  .registry(cors())",
    "  .registry(urlencoded({ extended: true }))",
    "  .registry(json())",
  ];
  if (set.has("orm")) {
    chain.push("  .registry(EnableOrm())");
  }
  if (set.has("redis") || set.has("auth")) {
    chain.push("  .registry(EnableRedis())");
  }
  if (set.has("auth")) {
    chain.push(
      '  .registry(Auth({ ignore: ["/api/pub/**"], redis: Redis }))',
    );
  }
  // __dirname：dev（src/main.ts）扫 src；build 后（dist/main.js）扫 dist，避免 require .ts
  chain.push("  .scan(__dirname)");
  chain.push("  .start();");

  return [
    ...imports,
    "",
    ...(notes.length ? [...notes, ""] : []),
    ...chain,
    "",
  ].join("\n");
}

module.exports = {
  MODULES,
  DB_CHOICES,
  resolveLatestPangzaVersion,
  resolveDependencies,
  resolveEnvLines,
  resolveDirs,
  generateApplicationYaml,
  generateMainTs,
};
