import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

const WEBCAMS = [
  {
    id: "overkalix-allsky",
    title: "Överkalix, Sweden",
    country: "Sweden",
    type: "image", // Imagem all-sky que se atualiza sozinha
    url: "https://allsky.ivebeentolapland.space/allsky/images/latest.jpg",
    refreshInterval: 30000, // 30 segundos
  },
  // Transmissão do canal: o link /live sempre aponta para a transmissão atual, mesmo que o YouTube
  // troque o ID do vídeo depois de uma queda. Para o player embutido, preencha channelId (UC...).
  { id: "overkalix-youtube", title: "Överkalix, Sweden", country: "Sweden", type: "youtube-live", handle: "ivebeentolapland", channelId: "" },
  { id: "Levi", title: "Levi, Finland", country: "Finland", type: "youtube", videoId: "rKfecmmzzw0" },
  { id: "kilpisjarvi", title: "Kilpisjärvi Finland", country: "Finland", type: "youtube", videoId: "ccTVAhJU5lg" },
  { id: "rovaniemi", title: "Rovaniemi Finland", country: "Finland", type: "youtube", videoId: "AvKdtZIb-6c" },
  {
    id: "landhotel-north",
    title: "Landhotel-North Iceland",
    country: "Iceland",
    type: "iframe",
    url: "https://g0.ipcamlive.com/player/player.php?alias=6565ed34e367a&autoplay=1&mute=1&disablezoombutton=1&disabledownloadbutton=1&disablenavigation=1",
  },
  {
    id: "landhotel-east",
    title: "Landhotel East-Iceland",
    country: "Iceland",
    type: "iframe",
    url: "https://g0.ipcamlive.com/player/player.php?alias=6501dd6068492&autoplay=1&mute=1&disablezoombutton=1&disabledownloadbutton=1&disablenavigation=1",
  },
];

const youtubeWatchUrl = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;
const youtubeLiveUrl = (handle) => `https://www.youtube.com/@${handle}/live`;
const youtubeLiveEmbed = (channelId) => `https://www.youtube.com/embed/live_stream?channel=${channelId}&autoplay=1&mute=1`;
const youtubeThumb = (videoId) => `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

function LiveBadge() {
  const { t } = useTranslation();
  return (
    <span className="absolute left-3.5 top-2.5 z-[2] rounded-lg bg-[#FF3232] px-2 py-0.5 text-xs font-bold tracking-wider text-white">
      {t("webcams.live")}
    </span>
  );
}

function AutoRefreshingImage({ cam }) {
  const { t } = useTranslation();
  const [version, setVersion] = useState(() => Date.now());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!cam.refreshInterval) return undefined;
    // Não recarrega a imagem com a aba oculta.
    const interval = setInterval(() => {
      if (!document.hidden) setVersion(Date.now());
    }, cam.refreshInterval);
    return () => clearInterval(interval);
  }, [cam.refreshInterval]);

  return (
    <div className="relative">
      {failed ? (
        <div className="flex h-44 w-80 items-center justify-center rounded-xl bg-black px-4 text-center text-sm text-slate-300">
          {t("webcams.imageError")}
        </div>
      ) : (
        <img
          src={`${cam.url}?t=${version}`}
          alt={cam.title}
          loading="lazy"
          onLoad={() => setFailed(false)}
          onError={() => setFailed(true)}
          className="h-44 w-80 rounded-xl bg-black object-cover"
        />
      )}
      <LiveBadge />
    </div>
  );
}

function IframeCam({ cam, active, onActivate }) {
  const { t } = useTranslation();
  // O player do ipcamlive só carrega depois do clique, como o do YouTube.
  if (active) {
    return (
      <iframe
        src={cam.url}
        width="320"
        height="180"
        frameBorder="0"
        allowFullScreen
        className="rounded-xl bg-[#222]"
        title={cam.title}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={onActivate}
      className="relative flex h-44 w-80 items-center justify-center rounded-xl bg-[#222] text-white"
      aria-label={`${t("webcams.load")}: ${cam.title}`}
    >
      <span className="rounded-full bg-black/70 p-4">▶️</span>
      <LiveBadge />
    </button>
  );
}

function YoutubeCam({ cam, active, onActivate }) {
  const { t } = useTranslation();
  if (active) {
    return (
      <iframe
        width="320"
        height="180"
        src={`https://www.youtube.com/embed/${cam.videoId}?autoplay=1&mute=1`}
        title={cam.title}
        frameBorder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="rounded-xl"
      />
    );
  }
  return (
    <button
      type="button"
      onClick={onActivate}
      className="relative block rounded-xl"
      title={t("webcams.play")}
      aria-label={`${t("webcams.play")}: ${cam.title}`}
    >
      <img src={youtubeThumb(cam.videoId)} alt="" loading="lazy" className="h-44 w-80 rounded-xl object-cover" />
      <span className="absolute left-1/2 top-1/2 z-[2] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/70 p-4">▶️</span>
      <LiveBadge />
    </button>
  );
}

// Sem ID de vídeo não há miniatura: o cartão abre o player (se houver channelId) ou o link /live.
function YoutubeLiveCam({ cam, active, onActivate }) {
  const { t } = useTranslation();
  if (active && cam.channelId) {
    return (
      <iframe
        width="320"
        height="180"
        src={youtubeLiveEmbed(cam.channelId)}
        title={cam.title}
        frameBorder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="rounded-xl"
      />
    );
  }
  const label = `${t("webcams.play")}: ${cam.title}`;
  const content = (
    <>
      <span className="rounded-full bg-black/70 p-4">▶️</span>
      <LiveBadge />
    </>
  );
  const className = "relative flex h-44 w-80 items-center justify-center rounded-xl bg-[#222] text-white";
  return cam.channelId ? (
    <button type="button" onClick={onActivate} className={className} title={t("webcams.play")} aria-label={label}>
      {content}
    </button>
  ) : (
    <a href={youtubeLiveUrl(cam.handle)} target="_blank" rel="noopener noreferrer" className={className} aria-label={label}>
      {content}
    </a>
  );
}

export default function WebcamGallery() {
  const { t } = useTranslation();
  const [activeCam, setActiveCam] = useState(null);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {WEBCAMS.map((cam) => {
        const openUrl =
          cam.type === "youtube" ? youtubeWatchUrl(cam.videoId)
            : cam.type === "youtube-live" ? youtubeLiveUrl(cam.handle)
              : cam.url;
        return (
          <div key={cam.id} className="flex min-h-[250px] flex-col items-center rounded-2xl bg-[#181e28] p-4 shadow-md">
            <div className="relative mb-2 flex w-full justify-center">
              {cam.type === "image" && <AutoRefreshingImage cam={cam} />}
              {cam.type === "youtube" && (
                <YoutubeCam cam={cam} active={activeCam === cam.id} onActivate={() => setActiveCam(cam.id)} />
              )}
              {cam.type === "youtube-live" && (
                <YoutubeLiveCam cam={cam} active={activeCam === cam.id} onActivate={() => setActiveCam(cam.id)} />
              )}
              {cam.type === "iframe" && (
                <IframeCam cam={cam} active={activeCam === cam.id} onActivate={() => setActiveCam(cam.id)} />
              )}
            </div>

            <div className="text-center text-lg font-semibold text-white">{cam.title}</div>
            <div className="mb-1 text-xs text-auroraGreen">{cam.country}</div>
            <a href={openUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-auroraGreen underline">
              {t("webcams.open")}
            </a>
          </div>
        );
      })}
    </div>
  );
}
