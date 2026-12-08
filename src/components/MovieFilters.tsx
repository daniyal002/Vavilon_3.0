import {
  Armchair,
  ChevronLeft,
  ChevronRight,
  Crown,
  Sofa,
} from "lucide-react";
import {
  CSSProperties,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { format, parseISO } from "date-fns";
import { ru } from "date-fns/locale";
import { Theater } from "../types/theater";
import "./MovieFilters.css";

interface MovieFiltersProps {
  dates: string[];
  selectedDate: string;
  onDateChange: (date: string) => void;
  theaters: Theater[];
  selectedTheater: string | null;
  onTheaterChange: (theaterId: string) => void;
}

interface DrumItem {
  id: string;
  label: string;
  content: ReactNode;
  longName?: boolean;
  veryLongName?: boolean;
}

interface FilterDrumProps {
  items: DrumItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  variant: "dates" | "halls";
  ariaLabel: string;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  horizontal: boolean;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const wrapIndex = (index: number, length: number) =>
  ((index % length) + length) % length;

function FilterDrum({
  items,
  selectedId,
  onSelect,
  variant,
  ariaLabel,
}: FilterDrumProps) {
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === selectedId),
  );
  const [virtualActiveIndex, setVirtualActiveIndex] = useState(selectedIndex);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [isMobile, setIsMobile] = useState(() =>
    window.matchMedia("(max-width: 767px)").matches,
  );
  const [isDragging, setIsDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  const geometry = useMemo(() => {
    const isHall = variant === "halls";
    const width = isHall ? (isMobile ? 108 : 132) : 76;
    const angleDegrees = isMobile ? (isHall ? 28 : 30) : isHall ? 24 : 28;
    const angle = (angleDegrees * Math.PI) / 180;
    const radius = (width * 0.95 + 6) / (2 * Math.tan(angle / 2));

    return {
      angle,
      radius,
      perspective: radius * 4.5,
      step: radius * angle,
    };
  }, [isMobile, variant]);

  const visibleSlots = useMemo(() => {
    if (!items.length) return [];
    if (items.length === 1) {
      return [{ virtualIndex: virtualActiveIndex, itemIndex: 0, offset: 0 }];
    }

    return Array.from({ length: 7 }, (_, slotIndex) => {
      const offset = slotIndex - 3;
      const virtualIndex = virtualActiveIndex + offset;
      return {
        virtualIndex,
        itemIndex: wrapIndex(virtualIndex, items.length),
        offset,
      };
    });
  }, [items.length, virtualActiveIndex]);

  const selectVirtualIndex = useCallback(
    (index: number) => {
      if (!items.length) return;
      const nextVirtualIndex = Math.round(index);
      const nextIndex = wrapIndex(nextVirtualIndex, items.length);
      setVirtualActiveIndex(nextVirtualIndex);
      if (items[nextIndex].id !== selectedId) onSelect(items[nextIndex].id);
    },
    [items, onSelect, selectedId],
  );

  useEffect(() => {
    if (!items.length) {
      setVirtualActiveIndex(0);
      return;
    }

    setVirtualActiveIndex((currentIndex) => {
      if (wrapIndex(currentIndex, items.length) === selectedIndex) {
        return currentIndex;
      }
      const nearestCycle = Math.round(
        (currentIndex - selectedIndex) / items.length,
      );
      return selectedIndex + nearestCycle * items.length;
    });
  }, [items.length, selectedIndex]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const measure = () => setViewportWidth(viewport.clientWidth);
    const media = window.matchMedia("(max-width: 767px)");
    const handleBreakpoint = () => setIsMobile(media.matches);
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    media.addEventListener("change", handleBreakpoint);
    measure();

    return () => {
      observer.disconnect();
      media.removeEventListener("change", handleBreakpoint);
    };
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (items.length < 2 || !event.isPrimary || event.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      horizontal: false,
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;

    if (!drag.horizontal) {
      if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < 5) return;
      if (Math.abs(deltaY) > Math.abs(deltaX)) {
        dragRef.current = null;
        return;
      }
      drag.horizontal = true;
      setIsDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    event.preventDefault();
    drag.lastX = event.clientX;
    suppressClickRef.current = true;
  };

  const finishPointerGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const deltaX = drag.lastX - drag.startX;
    const swipeThreshold = Math.max(20, geometry.step * 0.22);
    if (drag.horizontal && Math.abs(deltaX) >= swipeThreshold) {
      selectVirtualIndex(virtualActiveIndex + (deltaX < 0 ? 1 : -1));
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const destinations: Record<string, number> = {
      ArrowLeft: virtualActiveIndex - 1,
      ArrowRight: virtualActiveIndex + 1,
      Home: virtualActiveIndex - selectedIndex,
      End: virtualActiveIndex - selectedIndex + items.length - 1,
    };
    if (!(event.key in destinations)) return;
    event.preventDefault();
    selectVirtualIndex(destinations[event.key]);
  };

  return (
    <div
      className={`movie-filter-drum movie-filter-drum--${variant}${
        isDragging ? " is-grabbing" : ""
      }${items.length <= 1 ? " is-static" : ""}`}
      style={
        {
          "--vf-perspective": `${geometry.perspective}px`,
        } as CSSProperties
      }
    >
      <div
        ref={viewportRef}
        className="movie-filter-drum__viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointerGesture}
        onPointerCancel={finishPointerGesture}
      >
        <div className="movie-filter-drum__glow" aria-hidden="true" />
        <div className="movie-filter-drum__scene">
          <div
            className="movie-filter-drum__track"
            role="radiogroup"
            aria-label={ariaLabel}
          >
            {visibleSlots.map(({ virtualIndex, itemIndex, offset }) => {
              const item = items[itemIndex];
              const distance = Math.abs(offset);
              const theta = offset * geometry.angle;
              const visible = Math.abs(theta) < Math.PI / 2 && distance < 3.5;
              const x = geometry.radius * Math.sin(theta);
              const z = geometry.radius * (Math.cos(theta) - 1);
              const scale =
                1 - 0.14 * (1 - Math.exp(-distance * distance * 1.1));
              const projectedX = x / (1 - z / geometry.perspective);
              const arcFade =
                Math.exp(-0.17 * distance * distance) *
                clamp((3.5 - distance) / 0.75, 0, 1);
              const edgeFade = clamp(
                (viewportWidth / 2 + 18 - Math.abs(projectedX)) / 30,
                0,
                1,
              );
              const opacity = visible ? clamp(arcFade, 0, 1) * edgeFade : 0;
              const cardStyle = {
                "--vf-light": Math.exp(-distance * distance * 2.7).toFixed(4),
                opacity,
                visibility: opacity > 0.015 ? "visible" : "hidden",
                pointerEvents: opacity > 0.15 ? "auto" : "none",
                transform: `translate3d(${x.toFixed(3)}px, 0, ${z.toFixed(
                  3,
                )}px) rotateY(${theta.toFixed(5)}rad) scale(${scale.toFixed(5)})`,
              } as CSSProperties;

              return (
                <button
                  key={virtualIndex}
                  type="button"
                  role="radio"
                  aria-checked={offset === 0}
                  aria-label={item.label}
                  title={item.label}
                  tabIndex={offset === 0 ? 0 : -1}
                  className={`movie-filter-drum__card${
                    item.longName ? " has-long-name" : ""
                  }${item.veryLongName ? " has-very-long-name" : ""}`}
                  style={cardStyle}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    selectVirtualIndex(virtualIndex);
                  }}
                  onKeyDown={handleKeyDown}
                >
                  {item.content}
                </button>
              );
            })}
          </div>
        </div>
        {!items.length && (
          <span className="movie-filter-drum__empty" role="status">
            {variant === "dates" ? "Нет доступных дат" : "Нет доступных залов"}
          </span>
        )}
      </div>

      <button
        className="movie-filter-drum__arrow movie-filter-drum__arrow--prev"
        type="button"
        aria-label={variant === "dates" ? "Предыдущая дата" : "Предыдущий зал"}
        disabled={items.length <= 1}
        onClick={() => selectVirtualIndex(virtualActiveIndex - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <button
        className="movie-filter-drum__arrow movie-filter-drum__arrow--next"
        type="button"
        aria-label={variant === "dates" ? "Следующая дата" : "Следующий зал"}
        disabled={items.length <= 1}
        onClick={() => selectVirtualIndex(virtualActiveIndex + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}

const HallIcon = ({ theater }: { theater: Theater }) => {
  if (theater.type === "VIP") return <Crown aria-hidden="true" />;
  if (theater.type === "FLEXIBLE") return <Sofa aria-hidden="true" />;
  return <Armchair aria-hidden="true" />;
};

export function MovieFilters({
  dates,
  selectedDate,
  onDateChange,
  theaters,
  selectedTheater,
  onTheaterChange,
}: MovieFiltersProps) {
  const dateItems = useMemo<DrumItem[]>(
    () =>
      dates.map((date) => {
        const parsedDate = parseISO(date);
        return {
          id: date,
          label: format(parsedDate, "EEEE, d MMMM", { locale: ru }),
          content: (
            <span className="movie-filter-drum__content">
              <span className="movie-filter-drum__weekday">
                {format(parsedDate, "EEE", { locale: ru })}
              </span>
              <span className="movie-filter-drum__day">
                {format(parsedDate, "d")}
              </span>
              <span className="movie-filter-drum__month">
                {format(parsedDate, "MMM", { locale: ru })}
              </span>
            </span>
          ),
        };
      }),
    [dates],
  );

  const theaterItems = useMemo<DrumItem[]>(
    () =>
      theaters.map((theater) => ({
        id: theater.id.toString(),
        label: theater.name,
        longName: theater.name.length > 30,
        veryLongName: theater.name.length > 45,
        content: (
          <span className="movie-filter-drum__content movie-filter-drum__content--hall">
            <span className="movie-filter-drum__icon">
              <HallIcon theater={theater} />
            </span>
            <span className="movie-filter-drum__name">{theater.name}</span>
          </span>
        ),
      })),
    [theaters],
  );

  return (
    <div className="movie-filters">
      <div className="movie-filters__group">
        <FilterDrum
          items={dateItems}
          selectedId={selectedDate}
          onSelect={onDateChange}
          variant="dates"
          ariaLabel="Дата сеанса"
        />
      </div>

      {selectedTheater && (
        <div className="movie-filters__group">
          <FilterDrum
            items={theaterItems}
            selectedId={selectedTheater}
            onSelect={onTheaterChange}
            variant="halls"
            ariaLabel="Кинозал"
          />
        </div>
      )}
    </div>
  );
}
