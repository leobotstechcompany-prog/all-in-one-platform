<?php
declare(strict_types=1);

function report_docx_xml(string $value): string
{
    $value = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', ' ', $value) ?? '';
    return htmlspecialchars($value, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

function report_docx_value(array $data, string $key, string $fallback): string
{
    $value = $data[$key] ?? '';
    return is_string($value) && trim($value) !== '' ? trim($value) : $fallback;
}

function report_docx_paragraph(
    string $text,
    string $style = 'Normal',
    string $alignment = '',
    string $color = ''
): string {
    $properties = '<w:pStyle w:val="' . $style . '"/>';
    if ($alignment !== '') {
        $properties .= '<w:jc w:val="' . $alignment . '"/>';
    }

    $runProperties = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>';
    if ($color !== '') {
        $runProperties .= '<w:color w:val="' . $color . '"/>';
    }
    $lines = explode("\n", $text);
    $runs = [];
    foreach ($lines as $index => $line) {
        if ($index > 0) {
            $runs[] = '<w:r><w:br/></w:r>';
        }
        $runs[] = '<w:r><w:rPr>' . $runProperties . '</w:rPr><w:t xml:space="preserve">'
            . report_docx_xml($line) . '</w:t></w:r>';
    }

    return '<w:p><w:pPr>' . $properties . '</w:pPr>' . implode('', $runs) . '</w:p>';
}

function report_docx_page_break(): string
{
    return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

function report_docx_image(string $relationshipId, int $width, int $height, int $index): string
{
    $maxWidth = 5_760_000;
    $maxHeight = 6_800_000;
    $scale = min(1, $maxWidth / max(1, $width), $maxHeight / max(1, $height));
    $width = (int) round($width * $scale);
    $height = (int) round($height * $scale);
    $name = 'Evidence ' . $index;

    return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing>'
        . '<wp:inline distT="0" distB="0" distL="0" distR="0">'
        . '<wp:extent cx="' . $width . '" cy="' . $height . '"/>'
        . '<wp:docPr id="' . $index . '" name="' . $name . '"/>'
        . '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
        . '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        . '<pic:pic><pic:nvPicPr><pic:cNvPr id="' . $index . '" name="' . $name . '"/>'
        . '<pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' . $relationshipId . '"/>'
        . '<a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        . '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' . $width . '" cy="' . $height . '"/>'
        . '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
        . '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

function report_docx_content(array $data, array $evidence, array &$mediaFiles): string
{
    $blue = ($data['coverColour'] ?? '') === 'green' ? '3D7556' : '254E78';
    $logoPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'IMAGES' . DIRECTORY_SEPARATOR . 'image1.jpg';
    $logoSize = is_file($logoPath) ? getimagesize($logoPath) : false;
    if ($logoSize !== false) {
        $mediaFiles['word/media/rhibms-logo.jpg'] = file_get_contents($logoPath);
        $logoParagraph = report_docx_image('rId2', $logoSize[0] * 9525, $logoSize[1] * 9525, 1);
    } else {
        $logoParagraph = '';
    }
    $paragraphs = [
        $logoParagraph,
        report_docx_paragraph("REPUBLIQUE DU CAMEROUN\nPaix-Travail-Patrie\nMINISTERE DE L'ENSEIGNEMENT SUPERIEUR", 'Heading3', 'left'),
        report_docx_paragraph("REPUBLIC OF CAMEROON\nPeace-Work-Fatherland\nMINISTRY OF HIGHER EDUCATION", 'Heading3', 'right'),
        report_docx_paragraph(report_docx_value($data, 'institution', '[INSTITUTION NAME]'), 'Heading1', 'center', $blue),
        report_docx_paragraph(report_docx_value($data, 'department', '[DEPARTMENT / SPECIALISATION]'), 'Heading3', 'center'),
        report_docx_paragraph(
            'AN INTERNSHIP REPORT BASED ON A TWO MONTHS INTERNSHIP CARRIED OUT AT '
            . strtoupper(report_docx_value($data, 'organisation', '[ORGANISATION]'))
            . ' FROM ' . strtoupper(report_docx_value($data, 'startDate', '[START DATE]'))
            . ' TO ' . strtoupper(report_docx_value($data, 'endDate', '[END DATE]')),
            'Heading2',
            'center'
        ),
        report_docx_paragraph(
            'FOCUS AREA: ' . strtoupper(report_docx_value($data, 'focusArea', '[FOCUS AREA / PROJECT TITLE]')),
            'Subtitle',
            'center'
        ),
        report_docx_paragraph(
            'An Internship Report Submitted to ' . report_docx_value($data, 'institution', '[INSTITUTION NAME]')
            . ' in partial fulfillment of the requirement for the award of Higher National Diploma (HND) in '
            . report_docx_value($data, 'qualification', '[QUALIFICATION]') . '.',
            'Subtitle',
            'center'
        ),
        report_docx_paragraph('PRESENTED BY', 'Heading3', 'center'),
        report_docx_paragraph(strtoupper(report_docx_value($data, 'studentName', '[STUDENT NAME]')), 'Title', 'center'),
        report_docx_paragraph(strtoupper(report_docx_value($data, 'matricNumber', '[REGISTRATION NUMBER]')), 'Subtitle', 'center'),
        report_docx_paragraph(
            'ACADEMIC SUPERVISOR: ' . report_docx_value($data, 'academicSupervisor', '[ACADEMIC SUPERVISOR]')
            . "\nFIELD SUPERVISOR: " . report_docx_value($data, 'workSupervisor', '[FIELD SUPERVISOR]'),
            'Normal',
            'center'
        )
    ];
    $coverDetails = [
        'Submitted by: ' . report_docx_value($data, 'studentName', '[STUDENT NAME]'),
        'Registration number: ' . report_docx_value($data, 'matricNumber', '[REGISTRATION NUMBER]'),
        'Programme: ' . report_docx_value($data, 'qualification', '[QUALIFICATION]'),
        'Department: ' . report_docx_value($data, 'department', '[DEPARTMENT / SPECIALISATION]'),
        'Internship organisation: ' . report_docx_value($data, 'organisation', '[ORGANISATION]'),
        'Focus area: ' . report_docx_value($data, 'focusArea', '[FOCUS AREA / PROJECT TITLE]'),
        'Placement location: ' . report_docx_value($data, 'location', '[LOCATION]'),
        'Placement period: ' . report_docx_value($data, 'startDate', '[START DATE]')
            . ' to ' . report_docx_value($data, 'endDate', '[END DATE]'),
        'Academic supervisor: ' . report_docx_value($data, 'academicSupervisor', '[ACADEMIC SUPERVISOR]'),
        'Field supervisor: ' . report_docx_value($data, 'workSupervisor', '[FIELD SUPERVISOR]'),
        'Academic year: ' . report_docx_value($data, 'academicYear', '[ACADEMIC YEAR]')
    ];
    foreach ($coverDetails as $detail) {
        $paragraphs[] = report_docx_paragraph($detail, 'Normal', 'center');
    }

    $specs = [
        ['title' => 'CERTIFICATION', 'field' => '_certification', 'roman' => 'I', 'front' => true, 'certification' => true],
        ['title' => 'DEDICATION', 'field' => 'dedication', 'roman' => 'II', 'front' => true],
        ['title' => 'ACKNOWLEDGEMENTS', 'field' => 'acknowledgements', 'roman' => 'III', 'front' => true],
        ['title' => 'EXECUTIVE SUMMARY', 'field' => 'executiveSummary', 'roman' => 'IV', 'front' => true],
        ['title' => 'TABLE OF CONTENTS', 'field' => '_contents', 'roman' => 'V', 'front' => true, 'contents' => true],
        ['title' => 'LIST OF FIGURES', 'field' => 'figuresList', 'roman' => 'VI', 'front' => true, 'optional' => true, 'emptyText' => 'No figures are listed.'],
        ['chapter' => 'CHAPTER ONE', 'title' => 'GENERAL INTRODUCTION', 'field' => 'background', 'heading' => '1.1 Background Information on Internship', 'number' => '1'],
        ['title' => 'AIMS AND OBJECTIVES OF INTERNSHIP', 'field' => 'objectives', 'heading' => '1.2 Aims and Objectives of Internship', 'number' => '2'],
        ['title' => 'IMPORTANCE OF INTERNSHIP', 'field' => 'importance', 'heading' => '1.3 Importance of Internship', 'number' => '3'],
        ['title' => 'OPERATIONAL DEFINITION', 'field' => 'definitions', 'heading' => '1.4.1 Operational Definition', 'number' => '4'],
        ['title' => 'LIST OF ABBREVIATIONS', 'field' => 'abbreviations', 'heading' => '1.4.2 List of Abbreviations', 'number' => '5'],
        ['chapter' => 'CHAPTER TWO', 'title' => 'PRESENTATION OF THE ORGANISATION', 'field' => 'orgHistory', 'heading' => '2.1 Historical Background of the Organisation', 'number' => '6'],
        ['title' => 'AIMS AND OBJECTIVES OF THE ORGANISATION', 'field' => 'orgObjectives', 'heading' => '2.2 Aims and Objectives of the Organisation', 'number' => '7'],
        ['title' => 'ORGANISATIONAL STRUCTURE', 'field' => 'orgStructure', 'heading' => '2.3 The Organisational Structure', 'number' => '8'],
        ['title' => 'PRODUCTS AND SERVICES', 'field' => 'products', 'heading' => '2.4 Products and Services of the Organisation', 'number' => '9'],
        ['chapter' => 'CHAPTER THREE', 'title' => 'ACTIVITIES CARRIED OUT BY THE INTERN', 'field' => 'activities', 'heading' => '3.1 Activities Carried Out by the Intern', 'number' => '10'],
        ['title' => 'ACTIVITIES AND RESPONSIBILITIES', 'field' => 'keyTasks', 'heading' => 'Key Tasks and Responsibilities', 'number' => '11'],
        ['title' => 'FOCUS AREA', 'field' => 'focusArea', 'heading' => '3.2 Focus Area', 'number' => '12'],
        ['title' => 'TOOLS AND METHODS', 'field' => 'workMethods', 'heading' => 'Work Methods and Tools', 'number' => '13'],
        ['title' => 'THEORY AND PRACTICE', 'field' => 'theoryPractice', 'heading' => 'Theory and Practice', 'number' => '14'],
        ['title' => 'SIMILARITIES', 'field' => 'theorySimilarities', 'heading' => 'Similarities Between Theory and Practice', 'number' => '15'],
        ['title' => 'DIFFERENCES', 'field' => 'theoryDifferences', 'heading' => 'Differences Between Theory and Practice', 'number' => '16'],
        ['title' => 'SKILLS AND LESSONS LEARNED', 'field' => 'skillsLearned', 'heading' => 'Skills, Tools and Lessons Learned', 'number' => '17'],
        ['title' => 'PROJECT WORK', 'field' => 'projectSummary', 'heading' => 'Project Work and Practical Contributions', 'extraField' => '_projectLinks', 'extraHeading' => 'Related Project Links', 'number' => '18'],
        ['chapter' => 'CHAPTER FOUR', 'title' => 'EVALUATION OF THE INTERNSHIP', 'field' => 'strengths', 'heading' => '4.1 SWOT Analysis of the Organisation — 4.1.1 Strengths', 'number' => '19'],
        ['title' => 'WEAKNESSES', 'field' => 'weaknesses', 'heading' => '4.1.2 Weaknesses of the Organisation', 'number' => '20'],
        ['title' => 'OPPORTUNITIES', 'field' => 'opportunities', 'heading' => '4.1.3 Opportunities of the Organisation', 'number' => '21'],
        ['title' => 'THREATS', 'field' => 'threats', 'heading' => '4.1.4 Threats to the Organisation', 'number' => '22'],
        ['title' => 'EVALUATION OF INTERNSHIP', 'field' => 'experiences', 'experienceEvaluation' => true, 'number' => '23'],
        ['chapter' => 'CHAPTER FIVE', 'title' => 'RECOMMENDATIONS AND CONCLUSION', 'field' => 'recommendations', 'heading' => '5.1 Recommendations', 'number' => '24'],
        ['title' => 'CONCLUSION', 'field' => 'conclusion', 'heading' => '5.2 Conclusion', 'number' => '25'],
        ['title' => 'REFERENCES', 'field' => 'references', 'heading' => 'References', 'number' => '26'],
        ['title' => 'APPENDICES', 'field' => 'appendices', 'heading' => 'Appendices and Supporting Evidence', 'number' => '27']
    ];

    $contents = [
        ['Certification', 'I'], ['Dedication', 'II'], ['Acknowledgements', 'III'],
        ['Executive Summary', 'IV'], ['Table of Contents', 'V'], ['List of Figures', 'VI'],
        ['Chapter One: General Introduction', '1'], ['Chapter Two: Presentation of the Organisation', '6'],
        ['Chapter Three: Activities Carried Out by the Intern', '10'], ['Chapter Four: Evaluation of the Internship', '19'],
        ['Chapter Five: Recommendations and Conclusion', '24'], ['References', '26'], ['Appendices', '27']
    ];
    $firstEvidencePage = count(array_filter($specs, static fn(array $spec): bool => empty($spec['front']))) + 1;
    foreach ($specs as $index => $spec) {
        $paragraphs[] = report_docx_page_break();
        if (isset($spec['chapter'])) {
            $paragraphs[] = report_docx_paragraph($spec['chapter'], 'Heading2', 'center');
        }
        $paragraphs[] = report_docx_paragraph($spec['title'], 'Heading1', 'center');

        if (!empty($spec['certification'])) {
            $paragraphs[] = report_docx_paragraph(
                report_docx_value($data, 'studentName', '[STUDENT NAME]')
                . ' (Registration number: ' . report_docx_value($data, 'matricNumber', '[REGISTRATION NUMBER]')
                . '), a student of ' . report_docx_value($data, 'institution', '[INSTITUTION NAME]')
                . ', hereby presents this report on the internship completed at '
                . report_docx_value($data, 'organisation', '[ORGANISATION NAME]')
                . ' from ' . report_docx_value($data, 'startDate', '[START DATE]')
                . ' to ' . report_docx_value($data, 'endDate', '[END DATE]') . '.'
            );
            $paragraphs[] = report_docx_paragraph('This report is submitted in partial fulfilment of the requirements for the award of the Higher National Diploma.');
            $paragraphs[] = report_docx_paragraph('Workplace supervisor: ' . report_docx_value($data, 'workSupervisor', '________________________') . "\nSignature and date: ________________________");
            $paragraphs[] = report_docx_paragraph('Academic supervisor: ' . report_docx_value($data, 'academicSupervisor', '________________________') . "\nSignature and date: ________________________");
        } elseif (!empty($spec['contents'])) {
            if ($evidence) {
                $contents[] = ['Screenshot Evidence', (string) $firstEvidencePage];
            }
            foreach ($contents as [$label, $page]) {
                $paragraphs[] = report_docx_paragraph($label . '  ........................................  ' . $page);
            }
        } else {
            if (isset($spec['heading'])) {
                $paragraphs[] = report_docx_paragraph($spec['heading'], 'Heading3', 'center');
            }
            if (!empty($spec['experienceEvaluation'])) {
                foreach ([
                    ['4.2.1 Positive Experiences', 'positiveExperiences'],
                    ['4.2.2 Negative Experiences', 'negativeExperiences']
                ] as [$label, $key]) {
                    if (trim((string) ($data[$key] ?? '')) !== '') {
                        $paragraphs[] = report_docx_paragraph($label, 'Heading3', 'center');
                        $paragraphs[] = report_docx_paragraph((string) $data[$key]);
                    }
                }
                if (trim((string) ($data['experiences'] ?? '')) !== '') {
                    $paragraphs[] = report_docx_paragraph('Additional Evaluation Notes', 'Heading3', 'center');
                    $paragraphs[] = report_docx_paragraph((string) $data['experiences']);
                }
                if (trim((string) ($data['positiveExperiences'] ?? '') . ($data['negativeExperiences'] ?? '') . ($data['experiences'] ?? '')) === '') {
                    $paragraphs[] = report_docx_paragraph('Complete this section with specific, verified details from your internship before submitting.', 'SmallText');
                }
            } elseif (($spec['field'] ?? '') === 'figuresList' && trim((string) ($data['figuresList'] ?? '')) === '') {
                $paragraphs[] = report_docx_paragraph($spec['emptyText'], 'SmallText');
            } else {
                $field = $spec['field'];
                $text = trim((string) ($data[$field] ?? ''));
                $paragraphs[] = report_docx_paragraph(
                    $text !== '' ? $text : 'Complete this section with specific, verified details from your internship before submitting.',
                    $text !== '' ? 'Normal' : 'SmallText'
                );
            }

            if (($spec['extraField'] ?? '') === '_projectLinks') {
                $paragraphs[] = report_docx_paragraph($spec['extraHeading'], 'Heading3', 'center');
                $validLinks = array_filter(
                    is_array($data['projectLinks'] ?? null) ? $data['projectLinks'] : [],
                    static fn($link): bool => is_array($link) && trim((string) ($link['url'] ?? '')) !== ''
                );
                if (!$validLinks) {
                    $paragraphs[] = report_docx_paragraph('No project links have been added.', 'SmallText');
                } else {
                    foreach ($validLinks as $link) {
                        $paragraphs[] = report_docx_paragraph(
                            trim((string) ($link['label'] ?? 'Project')) . ': ' . trim((string) $link['url'])
                        );
                    }
                }
            }
        }

        $pageNumber = $spec['roman'] ?? ($spec['number'] ?? '');
        if ($pageNumber !== '') {
            $paragraphs[] = report_docx_paragraph((string) $pageNumber, 'PageNumber', 'right');
        }
    }

    foreach ($evidence as $index => $image) {
        $paragraphs[] = report_docx_page_break();
        $paragraphs[] = report_docx_paragraph('SCREENSHOT EVIDENCE', 'Heading1', 'center');
        $paragraphs[] = report_docx_paragraph($image['name'], 'SmallText', 'center');
        $imageSize = getimagesize($image['path']);
        if ($imageSize === false) {
            throw new RuntimeException('An uploaded screenshot could not be read as an image.');
        }
        $relationshipId = 'rId' . ($index + 3);
        $paragraphs[] = report_docx_image($relationshipId, $imageSize[0] * 9525, $imageSize[1] * 9525, $index + 1);
        $paragraphs[] = report_docx_paragraph((string) ($firstEvidencePage + $index), 'PageNumber', 'right');
        $extension = $image['mime'] === 'image/png' ? 'png' : 'jpg';
        $mediaFiles['word/media/evidence' . ($index + 1) . '.' . $extension] = file_get_contents($image['path']);
    }

    $section = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
        . '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>'
        . '</w:sectPr>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
        . ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
        . ' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
        . ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
        . ' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        . '<w:body>' . implode('', $paragraphs) . $section . '</w:body></w:document>';
}

function report_docx_styles(): string
{
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        . '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        . '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
        . '<w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:rPrDefault>'
        . '<w:pPrDefault><w:pPr><w:spacing w:after="200" w:line="360" w:lineRule="auto"/>'
        . '<w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>'
        . '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="38"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="SmallText"><w:name w:val="Small Text"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>'
        . '<w:style w:type="paragraph" w:styleId="PageNumber"><w:name w:val="Page Number"/><w:pPr><w:jc w:val="right"/></w:pPr><w:rPr><w:sz w:val="22"/></w:rPr></w:style>'
        . '</w:styles>';
}

function report_docx_create(array $data, array $evidence): string
{
    if (!class_exists(PharData::class)) {
        throw new RuntimeException('The PHP PharData extension is required for Word export.');
    }

    $mediaFiles = [];
    $document = report_docx_content($data, $evidence, $mediaFiles);
    $outputPath = tempnam(sys_get_temp_dir(), 'hnd-docx-');
    if ($outputPath === false) {
        throw new RuntimeException('Could not create a temporary Word document.');
    }
    unlink($outputPath);

    try {
        $archive = new PharData($outputPath, 0, null, Phar::ZIP);
        $archive->addFromString('[Content_Types].xml',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            . '<Default Extension="xml" ContentType="application/xml"/>'
            . '<Default Extension="png" ContentType="image/png"/>'
            . '<Default Extension="jpg" ContentType="image/jpeg"/>'
            . '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            . '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
            . '</Types>');
        $archive->addFromString('_rels/.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            . '</Relationships>');
        $relationships = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>';
        foreach (array_keys($mediaFiles) as $index => $mediaPath) {
            $relationships .= '<Relationship Id="rId' . ($index + 2)
                . '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/'
                . basename($mediaPath) . '"/>';
        }
        $archive->addFromString('word/_rels/document.xml.rels',
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            . $relationships . '</Relationships>');
        $archive->addFromString('word/document.xml', $document);
        $archive->addFromString('word/styles.xml', report_docx_styles());
        foreach ($mediaFiles as $path => $contents) {
            $archive->addFromString($path, $contents);
        }
        unset($archive);
        return $outputPath;
    } catch (Throwable $error) {
        if (is_file($outputPath)) {
            unlink($outputPath);
        }
        throw $error;
    }
}
