import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

export interface CanDeactivateLearningPathDraft {
  canDeactivate(): boolean | Observable<boolean> | Promise<boolean>;
}

export const learningPathUnsavedChangesGuard: CanDeactivateFn<CanDeactivateLearningPathDraft> = (
  component,
) => component.canDeactivate();
