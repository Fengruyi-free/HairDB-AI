# HairDB-AI 阶段 0–1 后端验收

验收目录为 `C:\Users\ASUS\orca\projects\hairdb-ai`。代码、测试和种子在 `backend/`，启动入口为 `scripts/start-backend.ps1`。

## 本机验证

| 验收项 | 命令或实测结果 |
| --- | --- |
| Python | 本机版本为 3.11.15，项目依赖安装于 `backend/.venv` |
| 全量测试 | 从 `backend` 运行 `./.venv/Scripts/python.exe -m pytest -q`，51 项通过 |
| 依赖 | 从 `backend` 运行 `./.venv/Scripts/python.exe -m pip check`，未发现损坏依赖 |
| 启动脚本及健康检查 | 从根目录运行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start-backend.ps1`，Uvicorn 监听 8000。真实 GET `/api/health` 为 HTTP 200 |
| 种子 | 健康检查返回 24 案例、33 染膏及双氧记录、12 配方、4 顾客。测试核验 10 项库存、3 项预警及 24 张对应 SVG |
| 真实 HTTP 回退 | 诊发上传 PNG 返回 HTTP 200 和 `rule_fallback`。工厂上传同一 PNG 返回 HTTP 503、`LM_STUDIO_NO_MODEL` 与加载指引 |
| 真实 HTTP 化学护栏 | 张姐档案配合 7 度目标返回 SSE HTTP 200，顺序为 `guardrail → content → result → telemetry → done`，结果为 RED，施工步骤为空 |
| 静态文件和导出 | 样例 SVG 和遥测 CSV 均为 HTTP 200，CSV 字节前缀为 `EF BB BF` |

测试覆盖全部 17 个方法与路径、原始 DDL 对照、种子事务回滚与重复启动、R01–R08 阈值和顾客档案保护、SQL 硬筛与加权排序、配方后检、SSE 分片与终止事件、静态素材、图片格式与 EXIF、超过 1 MiB 图片处理全程无临时文件、面部像素化和 CSV BOM。测试客户端产生一条 Starlette 对传统 HTTPX 适配器的弃用警告。

## LM Studio 实机边界

初查 1234 端口拒绝连接。最终复查时 `/v1/models`、`/api/v1/models`、`/api/v0/models` 均为 HTTP 200。兼容和旧版列表为空，原生 v1 列出两款指定 Qwen 和 Nomic 在内的 6 个可用模型，每款的 `loaded_instances` 均为空。官方 `lms ps --json` 返回 `[]`。因此本次实机证据覆盖可达、未加载、离线回退和本地安全拦截。测试以分块 HTTP 响应模拟视觉与文字推理、模型 ID 选取、实际声明的 `low/xhigh` 参数、`reasoning_content`、跨 SSE 分片的 `<think>`、真实用量字段透传与故障回退。模型出字、吞吐、native effort 参数在当前服务版本上的生效情况，待有已加载实例时补测。模型文件和设置沿用现场状态。 [LM Studio 已加载实例字段](https://lmstudio.ai/docs/developer/rest/list) · [Qwen3.8 支持的思考档位](https://lmstudio.ai/models/qwen/qwen3.8-27b)

遥测成本为可调情景估算。闭源默认按输入 5 元／百万 token、输出 20 元／百万 token计算，本地按实际请求耗时乘以 1.5 元／小时计算，单店月费按每次实时调用均值乘以 1,500 次外推。缺失用量用 0 加中文提示表示，回退的 0 token、0 模型费用与墙钟耗时来自规则路径。实机报告中没有模型吞吐或用量实绩。

## 数据偏差与联调待确认项

- 目前 24 条案例来自常见需求的原创演示设计，配有 SVG 插画和明确演示标记。契约真实性枚举没有“示意案例”，使用 `source=seed` 和 `light_retouch` 归类，并保留标题和说明的演示标记。自然干还原度属于演示标签。正式样本需要实采并核验来源。两条热烫知识项引用制造商资料，配方种子其余数据作为演示参考。 [威娜技术资料](https://www.wella.com/professional/m/_master/inspiration_gallery/DAWN/LOOKBOOKS-PAGES/Paride/Creatine_SEAL_Technical_Folder.pdf)
- 在可读任务单未定义响应形状、验收时尚无前端调用可读的情况下，品牌分组使用 `{brands: [{brand_code, brand_name, items}]}`，顾客列表使用 `{total, items}`，详情为平铺档案加 `service_logs`。JSON 列在响应中解码为 `face_geometry`、`parsed_recipe`；列表补充 `last_service_date`、`risk_tags`、`service_count`。无照片或无法识别时，待确认的诊发特征为 null。
- 按任务红牌阻断要求，SSE RED 结果的 `formula_plan.steps` 为空。由于当前字典可自动核验的工艺范围，配方接口只发布通过后检的单染步骤，多段色、漂染和烫发提示人工复核。R05 把可能头皮接触的化学服务按 9% 或更低上限预检。R08 继续作为黄色规则提示同日 6% 限制，不自动签发组合工艺。
- 看板 `red_guardrail_blocks` 合计已归档红牌施工记录与当前后端进程中的精算红牌次数。`validate` 属于实时表单预检，频繁修改表单不计为精算拦截。持久化精算拦截统计需要架构师确定保存位置。`upcoming_touchups_count` 使用未来 7 天窗口。
- 工厂模型 PASS 报告视觉风险，真实性仍待人工确认。人工审核请求沿用 v1 已有字段和 0.7 拦截阈值。未选择归档的采集预览使用响应内临时编号。
- 18 维特征检索独立可用。本阶段未启用可选 Nomic 语义向量。验收只停止本次启动的 Uvicorn 进程，独立烟测 SQLite 文件已清理。
