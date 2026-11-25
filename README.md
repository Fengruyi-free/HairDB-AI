# 发智通 HairDB-AI — 下沉市场美发多模态数据库与智能平台

基于本地 **LM Studio (`Qwen/Qwen3.8-27B`)** + **FastAPI 三库融合中台** + **React 19 轻量工作台**（阶段 1 Web Demo ➔ 阶段 2 Capacitor Android APK）。

## 核心设计文档

- [总体架构与工程规范](docs/ARCHITECTURE.md)
- [三库 Schema、18 维标签、Top-5 染膏字典与化学安全硬规则](docs/DATABASE_AND_RULES.md)
- [前后端 REST & SSE 接口契约](docs/API_CONTRACT.md)

## 快速启动

1. **启动并加载本地模型（LM Studio）**
   - 完整演示/压测：`lms load qwen/qwen3.8-27b`
   - 轻量快速联调：`lms load qwen/qwen3-vl-4b`
   - 确认 Local Server 监听 `http://127.0.0.1:1234/v1`

2. **启动后端（默认监听 `0.0.0.0:8000`）**
   ```powershell
   .\scripts\start-backend.ps1
   ```

3. **启动前端（默认监听 `http://localhost:5173`）**
   ```powershell
   .\scripts\start-frontend.ps1
   ```
