import {CommonModule, NgClass} from '@angular/common';
import {HttpErrorResponse, HttpResponse} from '@angular/common/http';
import {Component, DOCUMENT, inject, OnInit, ViewChild} from '@angular/core';
import {FormBuilder, FormGroup, FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButton} from '@angular/material/button';
import {MatDialog} from '@angular/material/dialog';
import {MatIcon} from '@angular/material/icon';
import {MatRadioButton, MatRadioGroup} from '@angular/material/radio';
import {MatSidenavContainer, MatSidenavContent} from '@angular/material/sidenav';
import {ActivatedRoute, Params, Router, RouterOutlet} from '@angular/router';
import {FileTypes} from '@core/file-types';
import {ProjectSubmissionService} from '@core/services/asset/project/project-submission.service';
import {ProjektMetierService} from '@core/services/asset/project/projekt-metier.service';
import {AuthenticationService} from '@core/services/authentication.service';
import {AuthenticationState} from '@core/services/authentication/authentication-method';
import {BreakpointObserverService, MediaSize} from '@core/services/breakpoint-observer.service';
import {URIComponentCodec} from '@core/services/codecs/uri-component-codec';
import {MapTextAlternativeService} from '@core/services/data-set/map-text-alternative.service';
import {DefaultMatDialogConfig} from '@core/services/default-mat-dialog-config';
import {IconRegistryService} from '@core/services/icon-registry.service';
import {KonsultMetierService} from '@core/services/konsult-metier.service';
import {KosMetierService} from '@core/services/kos-metier.service';
import {LogService} from '@core/services/log.service';
import {MAP_CONNECTOR_PARAMETERS_REQUIRED} from '@core/services/map/map-connector-required-parameters';
import {MAP_PROTOCOLS_SUPPORTED} from '@core/services/map/map-protocols';
import {PageTitleService} from '@core/services/page-title.service';
import {PropertiesMetierService} from '@core/services/properties-metier.service';
import {SnackBarService} from '@core/services/snack-bar.service';
import {ThemeCacheService} from '@core/services/theme-cache.service';
import {
    SuccessRestrictedRequestDialogComponent
} from '@features/data-set/components/success-restricted-request-dialog/success-restricted-request-dialog.component';
import {CloseEvent, DialogClosedData} from '@features/data-set/models/dialog-closed-data';
import {LinkedDatasetFromProject} from '@features/data-set/models/linked-dataset-from-project';
import {DetailFunctions} from '@features/data-set/pages/detail/detail-functions';
import {TranslatePipe, TranslateService} from '@ngx-translate/core';
import {ProjectListComponent} from '@shared/business/projects/project-list/project-list.component';
import {BannerButtonComponent} from '@shared/core/banner/banner-button/banner-button.component';
import {ButtonDisclosureComponent} from '@shared/core/common/button-disclosure/button-disclosure.component';
import {ErrorBoxComponent} from '@shared/core/common/error-box/error-box.component';
import {LoaderComponent} from '@shared/core/common/loader/loader.component';
import {TabComponent} from '@shared/core/common/tab/tab.component';
import {TabsComponent} from '@shared/core/common/tabs/tabs.component';
import {Level} from '@shared/core/layout/notification-template/notification-template.component';
import {PageHeadingComponent} from '@shared/core/layout/page-heading/page-heading.component';
import {PopoverComponent} from '@shared/core/layout/popover/popover.component';
import {RequestDetails} from '@shared/models/request-details';
import {ALL_TYPES} from '@shared/models/title-icon-type';
import {MetadataUtils} from '@shared/utils/metadata-utils';
import {ObservableUtils} from '@shared/utils/observable-utils';
import saveAs from 'file-saver';
import {ConnectorConnectorParameters, Licence, LicenceStandard, Media, MediaFile, Metadata} from 'micro_service_modules/api-kaccess';
import * as mediaType from 'micro_service_modules/api-kaccess/model/media';
import {Project} from 'micro_service_modules/projekt/projekt-model';
import moment from 'moment';
import {BehaviorSubject, combineLatest, from, Observable, of, throwError} from 'rxjs';
import {catchError, filter, map, switchMap, take, tap} from 'rxjs/operators';
import {DatasetInformationsComponent} from '../../components/dataset-informations/dataset-informations.component';
import {MapTabComponent} from '../../components/map-tab/map-tab.component';
import {SpreadsheetTabComponent} from '../../components/spreadsheet-tab/spreadsheet-tab.component';
import LicenceTypeEnum = Licence.LicenceTypeEnum;
import MediaTypeEnum = Media.MediaTypeEnum;

const actionOnStartCreateLinkedDataset = 'ON_START_CREATE_LINKED_DATASET';

@Component({
    selector: 'app-detail',
    templateUrl: './detail.component.html',
    styleUrls: ['./detail.component.scss'],
    imports: [CommonModule, MatSidenavContainer, MatSidenavContent, LoaderComponent, NgClass, PageHeadingComponent, TabsComponent, TabComponent, DatasetInformationsComponent, SpreadsheetTabComponent, MapTabComponent, ErrorBoxComponent, BannerButtonComponent, ButtonDisclosureComponent, MatIcon, FormsModule, ReactiveFormsModule, MatRadioGroup, MatRadioButton, MatButton, PopoverComponent, ProjectListComponent, RouterOutlet, TranslatePipe]
})
export class DetailComponent implements OnInit {
    MAX_DATASETS_DISPLAYED = 3;
    @ViewChild('formatDisclosure') formatDisclosure?: ButtonDisclosureComponent;
    @ViewChild(TabsComponent) detailTabs: TabsComponent;
    @ViewChild('informationsTab') informationsTab: TabComponent;
    @ViewChild('spreadsheetTab') spreadsheetTab: TabComponent;
    private readonly document = inject(DOCUMENT);
    private readonly mapTextAlternativeService = inject(MapTextAlternativeService);
    form: FormGroup;
    public selection: string;
    mediaType = mediaType.Media.MediaTypeEnum;
    mediaSize: MediaSize;
    mediaDataType = MediaTypeEnum;
    restrictedAccess: boolean;
    licenceLabel;
    conceptUri;
    usersDownloadableMedias: Media[] = [];
    // Indique si on affiche le loader pendant le téléchargement du media
    public isLoading = false;
    otherDatasets: Metadata[] = [];
    totalOtherDatasets: number;
    mediasTitle: string;

    mediaToDisplayTable: Media;
    mediaToDisplayMap: Media;

    private _metadata: Metadata | undefined;
    restrictedDatasetIcon = 'key_icon_88_secondary-color';
    selfDataIcon = 'self-data-icon';

    mapHasError = false;

    nbLinkedProjects = 1;

    /**
     * Permet de suivre la valeur du JDD récupéré. Nous devons passer par un Observable car le chargement
     * asynchrone du JDD n'est pas implémenté de telle sorte que le composant se charge avec le JDD déjà chargé
     * par conséquent tous les traitements ayant besoin de l'objet JDD doivent commencer leur traitement uniquement
     * quand cet observable émet une valeur de JDD non nulle
     * @private
     */
    private readonly metadataLoaded: BehaviorSubject<Metadata> = new BehaviorSubject<Metadata>(null);

    constructor(
        iconRegistryService: IconRegistryService,
        public dialog: MatDialog,
        private readonly themeCacheService: ThemeCacheService,
        private readonly fb: FormBuilder,
        private readonly konsultMetierService: KonsultMetierService,
        private readonly breakpointObserverService: BreakpointObserverService,
        private readonly kosMetierService: KosMetierService,
        private readonly route: ActivatedRoute,
        private readonly dataSetDetailsFunctions: DetailFunctions,
        private readonly translateService: TranslateService,
        private readonly snackBarService: SnackBarService,
        private readonly projectSubmissionService: ProjectSubmissionService,
        private readonly projektMetierService: ProjektMetierService,
        private readonly authenticationService: AuthenticationService,
        private readonly router: Router,
        private readonly activatedRoute: ActivatedRoute,
        private readonly propertiesMetierService: PropertiesMetierService,
        private readonly pageTitleService: PageTitleService,
        private readonly uriComponentCodec: URIComponentCodec,
        private readonly logService: LogService
    ) {
        this.mediaSize = this.breakpointObserverService.getMediaSize();
        this.form = this.fb.group({
            options: []
        });
        iconRegistryService.addAllSvgIcons(ALL_TYPES);
        themeCacheService.init();
    }

    /**
     * Getters and Setters
     */
    get metadata(): Metadata | undefined {
        return this._metadata;
    }

    set metadata(metadata: Metadata | undefined) {
        this._metadata = metadata;
        if (metadata) {
            this.metadataLoaded.next(metadata);
            this.loadOtherDatasets(metadata);
            if (metadata.resource_title) {
                this.pageTitleService.setPageTitle(metadata.resource_title, this.translateService.instant('pageTitle.defaultDetail'));
            } else {
                this.pageTitleService.setPageTitleFromUrl('/personal-space/selfdata-datasets');
            }
        }
    }

    get selectedItem(): Media {
        return this.form.controls.options.value;
    }

    set selectedItem(selectedItem: Media) {
        this.form.setValue({
            options: selectedItem || null
        });
    }

    get isRestricted(): boolean {
        return MetadataUtils.isRestricted(this.metadata);
    }

    get isSelfdata(): boolean {
        return MetadataUtils.isSelfdata(this.metadata);
    }

    /**
     * L'utilisateur connecté a les droits pour télécharger au moins un média de ce JDD.
     */
    get hasDownloadAccess(): boolean {
        return this.usersDownloadableMedias?.length > 0;
    }

    /**
     * Le JDD contient au moins un média de type FILE avec le contrat d'interface "dwnl",
     * indépendamment des droits d'accès de l'utilisateur.
     */
    get containsFileMedia(): boolean {
        return this.metadata?.available_formats?.some(
            media => media.media_type === 'FILE'
        ) ?? false;
    }

    get isSpreadsheetDisplayed(): boolean {
        for (const item of this.metadata.available_formats) {
            const objet: MediaFile = item as MediaFile;
            if (objet.file_type === FileTypes.TEXT_CSV ||
                objet.file_type === FileTypes.VND_MS_EXCEL) {
                this.mediaToDisplayTable = item;
                return true;
            }
        }

        return false;
    }

    get isMapDisplayed(): boolean {
        for (const item of this.metadata.available_formats) {
            const objet: MediaFile = item as MediaFile;
            if (objet.file_type === FileTypes.GEO_JSON ||
                MAP_PROTOCOLS_SUPPORTED.includes(objet.connector.interface_contract)) {
                this.mediaToDisplayMap = item;
                return true;
            }
        }

        return false;
    }

    /**
     * Alternative to the map (RGAA 4.8): selects the Tableau tab and moves the focus to it,
     * since the button that triggered it is removed with the map tab content.
     */
    showSpreadsheetTab(): void {
        this.detailTabs.selectTab(this.spreadsheetTab);
        this.document.getElementById(this.detailTabs.getSelectedTabId())?.focus();
    }

    /**
     * Alternative to the map when there is no Tableau tab (RGAA 4.8): the Informations tab
     * reveals and focuses the bounding box coordinates once rendered.
     */
    showMapTextAlternative(): void {
        this.mapTextAlternativeService.requestFocus();
        this.detailTabs.selectTab(this.informationsTab);
    }

    get themePicto(): string {
        return this.metadata.theme;
    }

    get themeLabel(): string {
        return this.themeCacheService.getThemeLabelFor(this.metadata);
    }

    get themeCode(): string {
        return this.metadata.theme;
    }

    get uuid(): string {
        return this.metadata?.global_id;
    }

    /**
     * Lifecycle methods
     */
    ngOnInit(): void {

        // Flow d'initialisation de la page
        this.route.params.pipe(
            tap(() => {
                this.isLoading = true;
                this.metadata = null;
            }),

            // On fait un appel REST pour récupèrer le JDD lié à partir de l'UUID dans la route
            switchMap((params: Params) => this.konsultMetierService.getMetadataByUuid(params.uuid)),

            // On vérifie en amont que les availables_formats sont présents, sinon tableau vide
            tap((metadata: Metadata) => {
                metadata.available_formats = metadata.available_formats ?? [];
            }),

            /// On veut initialiser d'autres trucs une fois qu'on a récupéré le JDD
            tap((metadata: Metadata) => {
                if (metadata) {
                    this.metadata = metadata;
                    this.restrictedAccess = this.metadata?.access_condition?.confidentiality?.restricted_access;
                    this.handleMetadataProperties(this.metadata);

                    // L'item sélectionné est le premier type FILE de la liste des formats disponibles
                    this.selectedItem = this.metadata.available_formats.find(f => f.media_type === 'FILE');
                    this.conceptUri = this.getConceptUri();
                    this.licenceLabel = this.getLicenceLabel();
                } else {
                    throw Error('Le JDD récupéré depuis le serveur est NUL, anormal, arrêt du traitement');
                }
            }),

            // on veut initialiser les médias téléchargeables
            switchMap((metadata: Metadata) => {
                return this.initDownloadableMedias().pipe(map(() => metadata));
            })
        ).subscribe({
            next: () => {
                this.isLoading = false;
                this.mediasTitle = this.buildTitleDatasetCard(); // Quand on a les dépendances, on construit le titre
            },
            complete: () => {
                this.isLoading = false;
            },
            error: (error: HttpErrorResponse) => {
                this.logService.error(error);
                this.isLoading = false;
                if (error.status == 400) {
                    this.router.navigate(['/error/400']);
                }
                if (error.status == 404) {
                    this.router.navigate(['/error/404']);
                }
                this.snackBarService.openSnackBar({
                    message: this.translateService.instant('error.technicalError'),
                    level: Level.ERROR
                });
            }
        });

        // On définit un comportement réactif :
        // Si la route contient l'action d'ouverture de popin et quand le JDD du détail est chargé
        combineLatest([this.route.queryParams, this.metadataLoaded]).pipe(
            // Alors on fait un traitement spécifique
            switchMap(([queryParams, metadata]) => {

                // Les 2 évènements ont bien eu lieu et sont définis
                const action = queryParams.action;
                if (action === actionOnStartCreateLinkedDataset && metadata != null) {

                    // Ouverture du workflow : demande d'accès
                    return this.openDialogsToCreateLinkedDataset();
                } else {

                    // interruption de l'évènement
                    return of(null);
                }
            }),

            // On continue si le workflow des popin a eu lieu
            filter((value) => {
                return value != null;
            })
        ).subscribe({
            // Sinon message d'erreur
            error: (e) => {
                console.error(e);
                this.snackBarService.add(
                    this.translateService.instant('metaData.error-request-access')
                );
            }
        });
    }

    /**
     * Other methods
     */

    /**
     * Fonction permettant de verifier si available_formats n'est pas vide et affiche le media_type
     * @param mediaData
     */
    isAvailableFormat(mediaData: string): boolean {
        const result = this.metadata.available_formats.filter(element =>
            element.media_type === mediaData
        );
        return result.length > 0;
    }

    /**
     * Fonction permettant de construire la chaine de caractère correspondant au titre selon les média_type
     */
    buildTitleDatasetCard(): string {
        if (this.metadata.available_formats.length === 0) {
            return null;
        }
        const arrayTemporary: string[] = [];
        if (this.isAvailableFormat(this.mediaDataType.File)) {
            arrayTemporary.push(this.translateService.instant('metaData.file'));
        }
        if (this.isAvailableFormat(this.mediaDataType.Series)) {
            arrayTemporary.push(this.translateService.instant('metaData.series'));
        }
        if (this.isAvailableFormat(this.mediaDataType.Service)) {
            arrayTemporary.push(this.translateService.instant('metaData.service'));
        }
        if (arrayTemporary.length === 1) { // 1 seul element ? rien à faire comme formatage
            return arrayTemporary[0];
        }
        const lastElement = arrayTemporary.pop();
        return arrayTemporary.join(', ') + ' ' + this.translateService.instant('common.et') + ' ' + lastElement;
    }

    /**
     * Fonction permettant de retourner l'extension du fichier
     */
    getMediaFileExtension(media: Media): string {
        return this.konsultMetierService.getMediaFileExtension(media);
    }

    /**
     * Function permettant de récupérer le nom du fichier à télécharger
     * @param response
     * @param media
     */
    downLoadFile(response: HttpResponse<Blob>, media: Media): void {
        const blob = new Blob([response.body], {type: response.body.type});
        // format du header content-disposition : attachment; filename="nom_fichier.ext"
        const filename = response?.headers?.get('content-disposition')?.split(';')[1].split('=')[1].replace(/"(.*)"/g, '$1').trim();

        saveAs(blob, filename || media.media_name);
    }

    /**
     * Fonction permettant de télécharger un fichier suivant son format
     */
    onDownloadFormat(): void {
        this.isLoading = true;
        const selectedItem = this.selectedItem;
        if (selectedItem) {
            this.konsultMetierService.downloadMetadataMedia(selectedItem.connector.url)
                .subscribe({
                    next: (response) => {
                        this.isLoading = false;
                        this.downLoadFile(response, selectedItem);
                    },
                    error: () => {
                        this.isLoading = false;
                        const message = this.translateService.instant('common.echec');
                        const linkLabel = this.translateService.instant('common.ici');
                        this.propertiesMetierService.get('front.contact').subscribe(link => {
                            this.snackBarService.openSnackBar({
                                message: `${message} <a href="${link}">${linkLabel}</a>.`,
                                level: Level.ERROR
                            });
                        });
                    }
                });
            this.formatDisclosure?.close();
        }
    }

    getLicenceLabel(): Observable<string> {
        if (this.metadata.access_condition?.licence.licence_type === LicenceTypeEnum.Standard) {
            const licenceStandard = this.metadata.access_condition.licence as LicenceStandard;
            const licenceCode = licenceStandard.licence_label;
            return this.kosMetierService.getLicenceLabelFromCode(licenceCode);
        }
        return null;
    }

    getConceptUri(): Observable<string> {
        if (this.metadata.access_condition.licence.licence_type === LicenceTypeEnum.Standard) {
            const licenceStandard = this.metadata.access_condition.licence as LicenceStandard;
            const licenceCode = licenceStandard.licence_label;
            return this.kosMetierService.getConceptUriFromCode(licenceCode);
        }
        return null;
    }

    /**
     * Fonction permettant de charger les média téléchargeables
     * @private
     */
    private initDownloadableMedias(): Observable<void> {

        // Si le tableau est vide
        if (!this.metadata || this.metadata.available_formats?.length === 0) {
            // Il n'y a donc pas de media a initialiser.
            return of(void 0);
        }

        return ObservableUtils
            .filter(this.metadata.available_formats)
            .using(media => this.dataSetDetailsFunctions.canDownloadMedia(media, this.metadata))
            .pipe(
                map((downloadableMedias: Media[]) => {
                    this.usersDownloadableMedias = downloadableMedias;
                })
            );
    }

    clickDeclareReuse(): Observable<boolean> {
        return from(this.router.navigate(['/projets/soumettre-un-projet'], {
            queryParams: {linkedDataset: this.metadata.global_id}
        }));
    }

    private goToLoginPage(queryParams: Params): Observable<boolean> {
        const promise = this.router.navigate(['/login'], {
            queryParams
        });

        return from(promise);
    }

    private loadOtherDatasets(metadata: Metadata): void {
        this.otherDatasets = [];
        this.konsultMetierService.getMetadatasWithSameTheme(metadata.global_id, this.MAX_DATASETS_DISPLAYED)
            .subscribe(otherDatasets => {
                this.otherDatasets = otherDatasets;
            });
        this.konsultMetierService.getNumberOfDatasetsOnTheSameTheme(this._metadata.global_id)
            .subscribe(result => this.totalOtherDatasets = result);
    }

    /**
     * Action déclenchée quand on clique sur le bouton de demande d'accès au JDD
     */
    handleClickRequestAccess(): void {
        this.authenticationService.authenticationChanged$.pipe(take(1)).pipe(
            switchMap((state: AuthenticationState) => {
                if (state === AuthenticationState.USER || state === AuthenticationState.USER_CAS) {
                    return this.openDialogsToCreateLinkedDataset();
                } else {
                    return this.goToLoginPage({
                        redirectTo: `/catalogue/detail/${this.uuid}/${this.uriComponentCodec.normalizeString(this.metadata.resource_title)}?action=${actionOnStartCreateLinkedDataset}`,
                        snackBar: 'project.buttonPopover.genericUnauthorizedMessage',
                    });
                }
            })
        ).subscribe({
            error: (e) => {
                console.error(e);
                this.snackBarService.add(
                    this.translateService.instant('metaData.error-request-access')
                );
            }
        });
    }

    /**
     * Action déclenchée au clic du bouton demande d'information
     */
    handleClickSelfdataInformationRequest(): void {
        this.router.navigate(['selfdata-information-request-creation'], {relativeTo: this.activatedRoute});
    }

    /**
     * Récupères l'icône à afficher à côté du titre du JDD
     * Rien ne sera affiché si concerné
     */
    getDatasetTitleIcon(): string {
        if (this.isRestricted) {
            return this.restrictedDatasetIcon;
        } else if (this.isSelfdata) {
            return this.selfDataIcon;
        }

        return null;
    }

    /**
     * Text alternative of the dataset title icon (RGAA 1.1)
     */
    getDatasetTitleIconAlt(): string {
        if (this.isRestricted) {
            return this.translateService.instant('conditionsUtilisationBox.donneesAccesRestreint');
        } else if (this.isSelfdata) {
            return this.translateService.instant('donneesPersonnellesBox.donneesPersonnelles');
        }

        return null;
    }

    /**
     * Ouvre une popin d'info que l'enregistrement PROJET à bien marché
     */
    public openDialogSuccessLinkedDataset(): void {
        const dialogConfig = new DefaultMatDialogConfig();
        this.dialog.open(SuccessRestrictedRequestDialogComponent, dialogConfig);
    }

    /**
     * Workflow d'enchaînement de popin pour pouvoir faire une demande d'accès à ce JDD restreint
     * @private
     */
    private openDialogsToCreateLinkedDataset(): Observable<boolean> {

        // Le projet choisi dans l'enchaînement des popins
        let projectSelected: Project;

        // Les détails de la requêtes saisis dans l'enchaînement des popins
        let requestDetail: RequestDetails;

        // Cet observable est direct et ne vient pas d'une action d'aller-retour entre popins
        let isNotPreviousObservable = true;

        // C'est parti : ouverture popin séléction de projet
        return this.projectSubmissionService.selectProjectsDialog(this._metadata).pipe(
            // Récupération retour popin projet
            switchMap((closedDataStep1: DialogClosedData<Project>) => {

                // Si il a bien choisi le projet on continue vers la saisie des détails
                if (closedDataStep1.closeEvent === CloseEvent.VALIDATION) {
                    projectSelected = closedDataStep1.data;

                    // Si le projet a une date de fin on la récupère pour pré-remplir la date de fin d'accès
                    let endDate;
                    if (projectSelected.expected_completion_end_date) {
                        endDate = moment(projectSelected.expected_completion_end_date);
                    }

                    // On continue en ouvrant la popin de saisie des détails de la demande
                    return this.projectSubmissionService.openDialogRequestDetails(endDate);
                }
                // Sinon On arrête tout maintenant : annulation
                else {
                    return of(null);
                }
            }),

            // On Continue la chaîne d'observable que quand l'utilisateur veut saisir une requête,
            // CAD la valeur passée dans la chaîne n'est pas nulle
            filter((wantsToContinue) => !!(wantsToContinue)),

            // Récupération retour popin : détails
            switchMap((closedDataStep2: DialogClosedData<RequestDetails>) => {

                // Si l'utilisateur a décidé d'aller en arrière
                if (closedDataStep2.closeEvent === CloseEvent.PREVIOUS) {

                    // Cet observable n'est plus direct on ne va pas traiter la chaîne de suite on s'interesse
                    // que a l'observable recursif créé après
                    isNotPreviousObservable = false;

                    // On recommence tout debuit le début (ouverture popin projet etc.)
                    return this.openDialogsToCreateLinkedDataset();
                }
                // Si il annule carrément on stop toute la chaîne
                else if (closedDataStep2.closeEvent === CloseEvent.CANCEL) {
                    return of(null);
                }
                // Cas classique l'utilisateur a choisi les 2 données qu'on veut
                else {
                    requestDetail = closedDataStep2.data;
                    return of({
                        datasetUuid: this.metadata.global_id,
                        project: projectSelected,
                        requestDetail
                    });
                }
            }),

            // On Continue la chaîne d'observable que dans un cas valide (pas d'annulation aller-retour on traite que l'observable
            // qui concernce la saisie finale des données requises)
            filter((value) => !!(isNotPreviousObservable && value)),

            // On a choisi les données on va créer ce qu'il faut dans le back end
            switchMap((linkToCreate: LinkedDatasetFromProject) => this.callbackCreateLinkedDataset(linkToCreate)),

            // Renvoie vrai
            map(() => true)
        );
    }

    /**
     * La callback appelée quand on veut vraiment créer la demande d'accès (JDD lié)
     * quand l'utilisateur finit de saisir le commentaire
     * @param linkToCreate l'objet saisi par l'enchaînement des popins
     * @private
     */
    private callbackCreateLinkedDataset(linkToCreate: LinkedDatasetFromProject): Observable<void> {
        if (linkToCreate) {
            this.isLoading = true;
            return this.projectSubmissionService.createLinkedDatasetFromProject(linkToCreate).pipe(
                catchError((error) => {
                    this.isLoading = false;
                    return throwError(() => error);
                }),
                tap(() => {
                    this.isLoading = false;
                    this.openDialogSuccessLinkedDataset();
                })
            );
        }

        return of(null);
    }

    /**
     * La callback appelée quand on veut s'assurer que les données carto liées au JDD sont complètes
     * @param metadata l'objet métadonnée du JDD
     * @private
     */
    private handleMetadataProperties(metadata: Metadata): void {
        if (this.isMapDisplayed) {
            // this.mediaToDisplayMap est positionné par le getter isMapDisplayed : c'est le média
            // RÉELLEMENT rendu sur la carte, pas available_formats[0].
            const media = this.mediaToDisplayMap;
            const objet = media as MediaFile;

            // Un GeoJSON téléchargé (média FILE) se rend directement depuis connector.url : il n'a
            // jamais de connector_parameters et ne doit pas bloquer la carte.
            if (objet.file_type === FileTypes.GEO_JSON) {
                this.mapHasError = false;
                return;
            }

            // Média SERVICE (WMS/WFS/WMTS…) : les 4 clés sont réellement nécessaires pour construire
            // la requête GetMap/GetFeature.
            const connectorParameters: ConnectorConnectorParameters[] = media.connector.connector_parameters;
            this.mapHasError = !connectorParameters
                || !this.hasAllRequiredKeys(connectorParameters, MAP_CONNECTOR_PARAMETERS_REQUIRED);
        }
    }

    // Vérification que toutes les clés obligatoires sont présentes et valides
    private hasAllRequiredKeys(connectorParameters: ConnectorConnectorParameters[], requiredKeys: string[]): boolean {
        return requiredKeys.every(requiredKey =>
            connectorParameters.some(obj => this.isValidObject(obj) && obj.key === requiredKey)
        );
    }

    // Validation d'un un objet
    private isValidObject(obj: any): boolean {
        return typeof obj.key === 'string' && 'value' in obj;
    }

    protected setLinkedProjectTotal($event: number): void {
        this.nbLinkedProjects = $event;
    }
}


