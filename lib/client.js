window.__ModuleLoader__.load({
	id: "dsh-deepseek-web",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const react = require("react");
		const h = react.createElement;

		/**
		 * 只等这两个客户端服务。打开独立窗口走宿主的 HTTP 路由，
		 * 不用 webview / sidebarRight / layout。
		 */
		const inject = ["slots", "locale"];

		/** 侧栏那一行的 id。 */
		const PANEL_ID = "deepseek-web";
		/** 排在官方几行之后。 */
		const ORDER = 1;
		/** 宿主路由：让系统浏览器以 --app 打开独立窗口。 */
		const OPEN_ROUTE = "/api/dsh-deepseek-web/open";
		/** 诊断路由：把客户端状态上报给宿主，便于排查。 */
		const DIAG_ROUTE = "/api/dsh-deepseek-web/diag";
		/** 诊断状态（内存）。 */
		const diag = { steps: [], errors: [] };

		/** 记录一步并上报；上报失败静默。 */
		function note(step, extra) {
			try {
				diag.steps.push(step + (extra === undefined ? "" : " " + JSON.stringify(extra)));
				void fetch(DIAG_ROUTE, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ steps: diag.steps.slice(-40), errors: diag.errors.slice(-20) }),
				}).catch(() => {});
			} catch {
				// 忽略
			}
		}

		/** 记录一个错误并上报。 */
		function noteError(where, error) {
			try {
				const text = String((error !== null && error !== undefined && error.message) || error);
				diag.errors.push(where + ": " + text);
				console.warn("[dsh-deepseek-web]", where, error);
			} catch {
				// 忽略
			}
			note("error@" + where);
		}

		/** 读当前界面语言。 */
		function activeLocale(ctx) {
			try {
				const locale = ctx.locale;
				if (locale === undefined || locale === null) return "";
				const snapshot = typeof locale.getSnapshot === "function" ? locale.getSnapshot() : undefined;
				const value = snapshot && typeof snapshot === "object" ? snapshot.active : locale.active;
				return String(value ?? "");
			} catch {
				return "";
			}
		}

		function isZh(ctx) {
			return activeLocale(ctx).toLowerCase().startsWith("zh");
		}

		function pick(ctx, zh, en) {
			return isZh(ctx) ? zh : en;
		}

		/** 鲸鱼小圆点。 */
		function WhaleBadge(h, size) {
			return h(
				"svg",
				{
					width: size,
					height: size,
					viewBox: "0 0 24 24",
					xmlns: "http://www.w3.org/2000/svg",
					"aria-hidden": "true",
					focusable: "false",
					style: { display: "block" },
				},
				h("circle", { cx: 12, cy: 12, r: 10.5, fill: "none", stroke: "currentColor", strokeWidth: 1.4 }),
				h("path", {
					d: "M5.9 13.4c0-2.2 1.6-3.8 3.6-3.8 1.9 0 3.1 1 4.2 1 .9 0 1.6-.4 2.2-1 .1 1.3-.7 2.4-2.1 2.9 1.4 1.6 3 3.1 4.4 4-1.7.3-3.4-.2-5.1-1.2-1.2 1-2.7 1.6-4.3 1.6-1.3 0-2.3-.8-2.3-2.1Z",
					fill: "currentColor",
				}),
				h("circle", { cx: 8.4, cy: 12.1, r: 0.6, fill: "var(--dsw-alias-bg-base, #ffffff)" }),
			);
		}

		/** 客户端插件主体。 */
		function apply(ctx) {
			note("apply", { locale: activeLocale(ctx) });

			/** 请宿主用系统 Chrome/Edge 打开独立窗口。 */
			const openWindow = () => {
				if (globalThis.dshDesktop === undefined) {
					window.alert(pick(ctx, "此功能仅支持 DSH 桌面版。", "This feature requires the DSH desktop app."));
					return;
				}
				note("open-requested");
				fetch(OPEN_ROUTE, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: "{}",
				})
					.then((response) => response.json())
					.then((body) => {
						if (body !== null && body !== undefined && body.ok === true) {
							note("open-ok", { browser: body.browser, profile: body.profile });
							return;
						}
						const detail = String((body && (body.detail || body.error)) || "");
						noteError("open", detail || "open failed");
						window.alert(pick(ctx, "无法打开 DeepSeek 独立窗口：" + detail, "Could not open the DeepSeek window: " + detail));
					})
					.catch((error) => {
						noteError("open-request", error);
						window.alert(pick(ctx, "无法打开 DeepSeek 独立窗口：" + String((error && error.message) || error), "Could not open the DeepSeek window: " + String((error && error.message) || error)));
					});
			};

			/**
			 * 侧栏那一行。侧栏外壳会把这一行包进自己的按钮，并在按钮上绑
			 * selectPanel(id)。我们在按钮上挂一个捕获阶段的 click 监听，抢在它
			 * 之前打开独立窗口并停掉冒泡——这样点图标、点文字、键盘回车都生效，
			 * 也不会去切中间列。若找不到外层按钮，就退回 span 自己的 onClick。
			 */
			const Row = ({ size }) => {
				const ref = react.useRef(null);
				react.useEffect(() => {
					const element = ref.current;
					if (element === null) return undefined;
					const button = element.closest("button");
					if (button === null) return undefined;
					const onClick = (event) => {
						try {
							event.stopPropagation();
							event.preventDefault();
						} catch {
							// 忽略
						}
						openWindow();
					};
					button.addEventListener("click", onClick, true);
					return () => button.removeEventListener("click", onClick, true);
				}, []);
				return h("span", {
					ref,
					style: { display: "inline-flex" },
					onClick: (event) => {
						try {
							event.stopPropagation();
							event.preventDefault();
						} catch {
							// 忽略
						}
						openWindow();
					},
				}, WhaleBadge(h, size));
			};

			ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
				name: "sidebar.panellist",
				id: PANEL_ID,
				order: ORDER,
				label: () => pick(ctx, "DeepSeek 网页版", "DeepSeek Web"),
			}, Row));
			note("row-registered");
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});