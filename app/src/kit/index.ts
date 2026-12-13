/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El kit de componentes de la UI común en PC. Mismos nombres, misma
 * anatomía y mismos estados que el kit de NIDO para Android
 * (src/ui/kit); cambia la plataforma (React con CSS, teclado y ratón).
 * Sus estilos viven en kit.css. Las vistas se rehacen solo con estas
 * piezas.
 */
export { Button } from "./Button";
export type { ButtonProps, ButtonVariant } from "./Button";
export { IconButton } from "./IconButton";
export { TopBar } from "./TopBar";
export { SegmentedControl, nextSegment } from "./SegmentedControl";
export { Card } from "./Card";
export { ListRow } from "./ListRow";
export { SectionHeader } from "./SectionHeader";
export { TextField } from "./TextField";
export { Switch } from "./Switch";
export { Checkbox } from "./Checkbox";
export { Chip, StatusPill } from "./Chip";
export { Banner } from "./Banner";
export { Dialog } from "./Dialog";
export type { DialogAction } from "./Dialog";
export { Sheet } from "./Sheet";
export { Toast } from "./Toast";
export { EmptyState } from "./EmptyState";
export { ProgressBar, Spinner, Skeleton, clampProgress } from "./Progress";
