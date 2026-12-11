import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { of } from 'rxjs';

import { LearningPathsCatalogComponent } from './learning-paths-catalog.component';
import { LearningPathService } from '../../../services/learning-path.service';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';

describe('LearningPathsCatalogComponent category browsing', () => {
  let fixture: ComponentFixture<LearningPathsCatalogComponent>;
  let component: LearningPathsCatalogComponent;
  let learningPaths: jasmine.SpyObj<LearningPathService>;
  let api: jasmine.SpyObj<ApiService>;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(async () => {
    learningPaths = jasmine.createSpyObj<LearningPathService>('LearningPathService', [
      'getAll',
      'getPublicStats',
    ]);
    learningPaths.getAll.and.returnValue(of({ data: [], pagination: null } as any));
    learningPaths.getPublicStats.and.returnValue(of({ data: null } as any));
    api = jasmine.createSpyObj<ApiService>('ApiService', ['get']);
    api.get.and.returnValue(of({ data: [] } as any));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'info', 'warning']);

    await TestBed.configureTestingModule({
      imports: [LearningPathsCatalogComponent, RouterTestingModule.withRoutes([])],
      providers: [
        { provide: LearningPathService, useValue: learningPaths },
        { provide: ApiService, useValue: api },
        { provide: ToastService, useValue: toast },
      ],
    })
      .overrideComponent(LearningPathsCatalogComponent, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(LearningPathsCatalogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('loads all active categories independently of the paginated paths', () => {
    const categories = [
      { _id: '507f1f77bcf86cd799439011', name: 'Frontend', icon: '🧭' },
      { _id: '507f1f77bcf86cd799439012', name: 'Data', icon: '📊' },
    ];
    api.get.and.returnValue(of({ data: categories } as any));

    fixture.destroy();
    fixture = TestBed.createComponent(LearningPathsCatalogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledWith('/categories');
    expect(component.categories().map(({ id }) => id)).toEqual(jasmine.arrayContaining(categories.map(({ _id }) => _id)));
    expect(component.categories().length).toBe(2);
  });

  it('sends the selected category id as a backend query parameter', () => {
    const category = { _id: '507f1f77bcf86cd799439011', name: 'Frontend', icon: '🧭' };
    component.setCategory(category._id);
    (component as any).rememberCategories([{ _id: 'path-1', category }]);

    const params = (component as any).toApiParams((component as any).query());
    expect((component as any).query().category).toBe(category._id);
    expect(params.category).toBe(category._id);
    expect(component.categories()).toEqual([{ id: category._id, name: category.name, icon: category.icon }]);
    expect(component.hasActiveFilters()).toBeTrue();

    component.clearFilters();
    expect(component.selectedCategory()).toBeNull();
  });
});
