import ExecutionEnvironment from "@docusaurus/ExecutionEnvironment";

if (ExecutionEnvironment.canUseDOM) {
  const aDOM = document.getElementById("beian");
  if (aDOM) {
    if (location.hostname === "supercodepower.com") {
      aDOM.innerText = "晋ICP备19004813号-2";
    } else {
      // skychx.com
      aDOM.innerText = "晋ICP备19004813号-3";
    }
  }

  // medium-zoom 在 docusaurus.config.js 中设置了 margin: 80，桌面端留白合适，
  // 但手机端（单栏布局 <= 996px）左右各减 80px 会导致放大后的宽度比正文图片还小（变成缩小）。
  // 在打开前动态根据视口宽度调整 margin，保持桌面端 80px、移动端 0px。
  document.addEventListener(
    "medium-zoom:open",
    (event) => {
      const zoom = event.detail?.zoom;
      if (!zoom) return;
      zoom.update({
        margin: window.innerWidth <= 996 ? 0 : 80,
      });
    },
    true
  );
}
