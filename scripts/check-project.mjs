import { readFile, access } from "node:fs/promises";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const documents = [
  "README.md", "AGENTS.md", "HANDOFF.md", "TASKS.md",
  "docs/ARCHITECTURE.md", "docs/DECISIONS.md", "docs/DEVICES.md", "docs/MVP.md", "docs/IPHONE.md", "docs/WORKLOG.md",
];
const allowedStatuses = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"];

async function main() {
  const errors = [];
  const texts = new Map();
  for (const file of documents) {
    texts.set(file, await readFile(resolve(root, file), "utf8"));
  }
  await access(resolve(root, ".gitignore"));
  const tasksText = texts.get("TASKS.md");
  const taskLines = tasksText.split("\n").filter((line) => /^\| T\d+ \|/.test(line));
  const tasks = new Map();
  for (const line of taskLines) {
    const cells = line.slice(1, -1).split("|").map((cell) => cell.trim());
    if (cells.length !== 6) {
      errors.push("Неверное количество столбцов: " + line);
      continue;
    }
    const [id, status, title, acceptance, after, evidence] = cells;
    if (tasks.has(id)) errors.push("Повторяется ID: " + id);
    if (!allowedStatuses.includes(status)) errors.push(id + ": неизвестный статус " + status);
    if (!title || !acceptance) errors.push(id + ": отсутствует описание или критерий готовности");
    const dependencies = after === "—" ? [] : after.split(",").map((item) => item.trim());
    tasks.set(id, { status, dependencies, evidence });
  }
  for (let index = 1; index <= 60; index++) {
    const id = "T" + String(index).padStart(2, "0");
    if (!tasks.has(id)) errors.push("Отсутствует исходная задача: " + id);
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visiting.has(id)) {
      errors.push("Цикл зависимостей у " + id);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const task = tasks.get(id);
    for (const dependency of task.dependencies) {
      if (!tasks.has(dependency)) {
        errors.push(id + ": неизвестная зависимость " + dependency);
      } else {
        visit(dependency);
        if (task.status === "DONE" && tasks.get(dependency).status !== "DONE") {
          errors.push(id + ": зависимость " + dependency + " ещё не DONE");
        }
      }
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const [id, task] of tasks) {
    visit(id);
    if (task.status === "DONE" && !/\[[^\]]+\]\(docs\/WORKLOG\.md#[^)]+\)/.test(task.evidence)) {
      errors.push(id + ": для DONE нужна ссылка на конкретную запись docs/WORKLOG.md");
    }
    if (task.status === "BLOCKED" && (!task.evidence || task.evidence === "—")) {
      errors.push(id + ": для BLOCKED нужно объяснение препятствия или ссылка на него");
    }
  }
  const counts = Object.fromEntries(allowedStatuses.map((status) => [status, 0]));
  for (const task of tasks.values()) {
    if (allowedStatuses.includes(task.status)) counts[task.status]++;
  }
  const completion = tasksText.match(/Выполнено: \*\*(\d+)\/(\d+)\*\*/);
  if (!completion || Number(completion[1]) !== counts.DONE || Number(completion[2]) !== tasks.size) {
    errors.push("Сводка выполненных задач не соответствует строкам реестра");
  }
  for (const status of allowedStatuses) {
    const match = tasksText.match(new RegExp(status + ": \\*\\*(\\d+)\\*\\*"));
    if (!match || Number(match[1]) !== counts[status]) {
      errors.push("Неверный счётчик " + status);
    }
  }
  for (const [file, text] of texts) {
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const link = match[1];
      if (/^[a-z][a-z\d+.-]*:/i.test(link)) continue;
      const [path, fragment] = link.split("#");
      const target = resolve(root, dirname(file), decodeURIComponent(path));
      const rel = relative(root, target);
      if (rel === ".." || rel.startsWith(".." + sep)) {
        errors.push(file + ": ссылка выходит за пределы проекта: " + link);
        continue;
      }
      try {
        await access(target);
        if (target === resolve(root, "docs/WORKLOG.md") && fragment) {
          const log = texts.get("docs/WORKLOG.md");
          const exists = log.split("\n").some((line) => line.replace(/^#{1,6}\s+/, "") === fragment);
          if (!exists) errors.push(file + ": запись журнала не найдена: " + fragment);
        }
      } catch {
        errors.push(file + ": отсутствует файл по ссылке " + link);
      }
    }
  }
  if (errors.length) {
    for (const error of errors) console.error("Ошибка: " + error);
    process.exitCode = 1;
    return;
  }
  console.log("Документы и локальные ссылки: OK");
  console.log("Задачи и граф зависимостей: OK (" + tasks.size + ")");
  console.log("Статусы: " + JSON.stringify(counts));
  console.log("Проверка относится к документации; реальные устройства не проверялись.");
}

main().catch((error) => {
  console.error("Не удалось проверить проект: " + error.message);
  process.exitCode = 1;
});
